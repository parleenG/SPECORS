use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};

mod desktop_target;
mod local_voice;
mod native_insertion;
mod wake_phrase;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const SPEECH_MODEL_URL: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin";
const SPEECH_MODEL_SHA256: &str =
    "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";
const MAX_AUDIO_SECONDS: usize = 45;
const AUDIO_SAMPLE_RATE: usize = 16_000;
const MAX_MODEL_BYTES: u64 = 100 * 1024 * 1024;
const MAX_AUDIO_SEGMENT_BYTES: usize = 2_000_000;
const MAX_PENDING_AUDIO_BYTES: u64 = 4 * 1024 * 1024;
const MAX_LOCAL_MODEL_RESPONSE_BYTES: usize = 1_000_000;
const MAX_LOCAL_MODEL_LIST_BYTES: usize = 256_000;
static AUDIO_SPOOL_SEQUENCE: AtomicU64 = AtomicU64::new(0);
// Serialize quota checks and writes so concurrent capture callbacks cannot
// race past the global pending-audio disk budget.
static AUDIO_SPOOL_LOCK: Mutex<()> = Mutex::new(());

fn ensure_audio_spool_capacity(
    pending_bytes: u64,
    incoming_bytes: usize,
) -> Result<(), &'static str> {
    let incoming_bytes = u64::try_from(incoming_bytes).unwrap_or(u64::MAX);
    if pending_bytes.saturating_add(incoming_bytes) > MAX_PENDING_AUDIO_BYTES {
        return Err("Local transcription is behind. Capture has been paused to protect memory and disk space; try again after processing catches up.");
    }
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SpeechModelStatus {
    installed: bool,
    size_bytes: Option<u64>,
}

fn speech_model_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate app data directory: {error}"))?;
    Ok(directory.join("models").join("ggml-tiny.bin"))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalModelChatRequest {
    base_url: String,
    model: String,
    system: String,
    user: String,
}

fn validate_loopback_model_url(base_url: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(base_url.trim())
        .map_err(|_| "Enter a valid local model server URL.".to_string())?;
    let loopback = matches!(
        url.host_str(),
        Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
    );
    if url.scheme() != "http"
        || !loopback
        || url.username() != ""
        || url.password().is_some()
        || !matches!(url.path(), "" | "/")
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("For privacy, the semantic model endpoint must be an HTTP loopback address (localhost or 127.0.0.1).".into());
    }
    Ok(url)
}

fn local_model_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        // Prompt text must never leave loopback through a configured system proxy.
        .no_proxy()
        // A loopback server must not be able to redirect prompt content to a remote host.
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(3))
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|error| format!("Could not initialize local model client: {error}"))
}

fn local_model_chat(request: LocalModelChatRequest) -> Result<String, String> {
    if request.model.trim().is_empty()
        || request.model.len() > 200
        || request.system.len() > 30_000
        || request.user.len() > 80_000
    {
        return Err("The local model request is empty or exceeds its safety limits.".into());
    }
    let mut url = validate_loopback_model_url(&request.base_url)?;
    let base_path = url.path().trim_end_matches('/').to_string();
    url.set_path(&format!("{base_path}/v1/chat/completions"));
    let client = local_model_client()?;
    let response = client.post(url)
        .json(&serde_json::json!({
            "model": request.model,
            "temperature": 0,
            "stream": false,
            "messages": [
                {"role": "system", "content": request.system},
                {"role": "user", "content": request.user}
            ]
        }))
        .send()
        .map_err(|error| format!("Local semantic model is unavailable. Start the configured local model server and try again: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Local semantic model returned an error: {error}"))?;
    if response
        .content_length()
        .is_some_and(|size| size > MAX_LOCAL_MODEL_RESPONSE_BYTES as u64)
    {
        return Err("Local model response exceeded the allowed size.".into());
    }
    let mut limited_response = response.take(MAX_LOCAL_MODEL_RESPONSE_BYTES as u64 + 1);
    let mut bytes = Vec::new();
    limited_response
        .read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read local model response: {error}"))?;
    if bytes.len() > MAX_LOCAL_MODEL_RESPONSE_BYTES {
        return Err("Local model response exceeded the allowed size.".into());
    }
    let payload: serde_json::Value = serde_json::from_slice(&bytes)
        .map_err(|_| "Local model returned invalid JSON.".to_string())?;
    let content = payload["choices"][0]["message"]["content"]
        .as_str()
        .ok_or_else(|| "Local model response did not contain a chat completion.".to_string())?;
    if content.trim().is_empty() || content.len() > MAX_LOCAL_MODEL_RESPONSE_BYTES {
        return Err("Local model returned an empty or oversized completion.".into());
    }
    Ok(content.to_string())
}

#[tauri::command]
async fn local_semantic_model_chat(request: LocalModelChatRequest) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || local_model_chat(request))
        .await
        .map_err(|error| format!("Local model task failed: {error}"))?
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalModelListRequest {
    base_url: String,
}

fn local_model_list(base_url: String) -> Result<Vec<String>, String> {
    let mut url = validate_loopback_model_url(&base_url)?;
    let base_path = url.path().trim_end_matches('/').to_string();
    url.set_path(&format!("{base_path}/v1/models"));
    let response = local_model_client()?
        .get(url)
        .send()
        .map_err(|error| format!("Could not reach the local model server: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Local model server returned an error: {error}"))?;
    if response
        .content_length()
        .is_some_and(|size| size > MAX_LOCAL_MODEL_LIST_BYTES as u64)
    {
        return Err("The local model list exceeded the allowed size.".into());
    }
    let mut limited = response.take(MAX_LOCAL_MODEL_LIST_BYTES as u64 + 1);
    let mut bytes = Vec::new();
    limited
        .read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read the local model list: {error}"))?;
    if bytes.len() > MAX_LOCAL_MODEL_LIST_BYTES {
        return Err("The local model list exceeded the allowed size.".into());
    }
    let payload: serde_json::Value = serde_json::from_slice(&bytes)
        .map_err(|_| "The local model server returned invalid JSON.".to_string())?;
    let data = payload
        .get("data")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| {
            "The local model server did not return an OpenAI-compatible model list.".to_string()
        })?;
    let mut models = data
        .iter()
        .filter_map(|item| item.get("id").and_then(serde_json::Value::as_str))
        .map(str::trim)
        .filter(|id| !id.is_empty() && id.len() <= 200)
        .map(str::to_owned)
        .collect::<Vec<_>>();
    models.sort();
    models.dedup();
    if models.is_empty() {
        return Err("No usable model IDs were returned by the local server.".into());
    }
    Ok(models)
}

#[tauri::command]
async fn local_semantic_list_models(request: LocalModelListRequest) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || local_model_list(request.base_url))
        .await
        .map_err(|error| format!("Local model discovery task failed: {error}"))?
}

#[tauri::command]
fn speech_model_status(app: AppHandle) -> Result<SpeechModelStatus, String> {
    let path = speech_model_path(&app)?;
    let metadata = fs::metadata(&path).ok();
    let size_bytes = metadata.map(|item| item.len());
    let installed =
        size_bytes.is_some_and(|size| size > 50 * 1024 * 1024) && verify_model_file(&path);
    Ok(SpeechModelStatus {
        installed,
        size_bytes,
    })
}

#[tauri::command]
async fn download_speech_model(app: AppHandle) -> Result<(), String> {
    let path = speech_model_path(&app)?;
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || download_model(&path, &progress_app))
        .await
        .map_err(|error| format!("Model download task failed: {error}"))?
}

fn verify_model_file(path: &PathBuf) -> bool {
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let Ok(count) = file.read(&mut buffer) else {
            return false;
        };
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    format!("{:x}", hasher.finalize()) == SPEECH_MODEL_SHA256
}

fn download_model(path: &PathBuf, app: &AppHandle) -> Result<(), String> {
    if path.exists() && verify_model_file(path) {
        let _ = app.emit("speech-model-progress", 100_u8);
        return Ok(());
    }

    let directory = path.parent().ok_or("Invalid model directory")?;
    fs::create_dir_all(directory)
        .map_err(|error| format!("Could not create model directory: {error}"))?;
    let partial = path.with_extension("bin.part");
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(900))
        .build()
        .map_err(|error| format!("Could not create download client: {error}"))?;
    let mut response = client
        .get(SPEECH_MODEL_URL)
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(|error| format!("Could not download the offline speech model: {error}"))?;

    if response
        .content_length()
        .is_some_and(|size| size > MAX_MODEL_BYTES)
    {
        return Err("The speech model download exceeded the allowed size.".into());
    }

    let expected_size = response.content_length();
    let mut file =
        File::create(&partial).map_err(|error| format!("Could not create model file: {error}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    let mut downloaded = 0_u64;

    loop {
        let count = response
            .read(&mut buffer)
            .map_err(|error| format!("Model download was interrupted: {error}"))?;
        if count == 0 {
            break;
        }
        downloaded += count as u64;
        if downloaded > MAX_MODEL_BYTES {
            let _ = fs::remove_file(&partial);
            return Err("The speech model download exceeded the allowed size.".into());
        }
        hasher.update(&buffer[..count]);
        file.write_all(&buffer[..count])
            .map_err(|error| format!("Could not save the speech model: {error}"))?;

        if let Some(total) = expected_size {
            let progress = ((downloaded.saturating_mul(100) / total.max(1)).min(99)) as u8;
            let _ = app.emit("speech-model-progress", progress);
        }
    }

    file.sync_all()
        .map_err(|error| format!("Could not finalize model file: {error}"))?;
    let actual_hash = format!("{:x}", hasher.finalize());
    if actual_hash != SPEECH_MODEL_SHA256 {
        let _ = fs::remove_file(&partial);
        return Err("The downloaded model failed its SHA-256 integrity check.".into());
    }

    drop(file);
    if path.exists() {
        fs::remove_file(path)
            .map_err(|error| format!("Could not replace old speech model: {error}"))?;
    }
    fs::rename(&partial, path)
        .map_err(|error| format!("Could not install speech model: {error}"))?;
    let _ = app.emit("speech-model-progress", 100_u8);
    Ok(())
}

fn audio_spool_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|error| format!("Could not locate local audio cache: {error}"))?
        .join("audio-spool");
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create local audio cache: {error}"))?;
    Ok(directory)
}

fn write_spooled_audio_segment(app: &AppHandle, pcm_base64: String) -> Result<String, String> {
    let _spool_guard = AUDIO_SPOOL_LOCK
        .lock()
        .map_err(|_| "The local audio cache is temporarily unavailable.")?;
    if pcm_base64.len() > MAX_AUDIO_SEGMENT_BYTES {
        return Err("Audio segment exceeds the local spool limit.".into());
    }
    let bytes = BASE64
        .decode(pcm_base64)
        .map_err(|error| format!("Invalid audio payload: {error}"))?;
    if bytes.len() % 2 != 0
        || bytes.len() < 8_000
        || bytes.len() > AUDIO_SAMPLE_RATE * MAX_AUDIO_SECONDS * 2
    {
        return Err("Audio segment has an invalid duration or sample format.".into());
    }

    let directory = audio_spool_directory(app)?;
    let mut pending_bytes = 0_u64;
    for entry in fs::read_dir(&directory)
        .map_err(|error| format!("Could not inspect local audio cache: {error}"))?
    {
        let entry =
            entry.map_err(|error| format!("Could not inspect audio cache entry: {error}"))?;
        if entry
            .path()
            .extension()
            .is_some_and(|extension| extension == "pcm")
        {
            pending_bytes = pending_bytes
                .saturating_add(entry.metadata().map(|metadata| metadata.len()).unwrap_or(0));
        }
    }
    ensure_audio_spool_capacity(pending_bytes, bytes.len()).map_err(str::to_owned)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("System clock is unavailable: {error}"))?
        .as_nanos();
    let sequence = AUDIO_SPOOL_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let spool_id = format!("{}-{}-{}", std::process::id(), timestamp, sequence);
    let path = directory.join(format!("{spool_id}.pcm"));
    fs::write(&path, bytes)
        .map_err(|error| format!("Could not save audio to the local cache: {error}"))?;
    Ok(spool_id)
}

#[tauri::command]
async fn spool_audio_segment(app: AppHandle, pcm_base64: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || write_spooled_audio_segment(&app, pcm_base64))
        .await
        .map_err(|error| format!("Audio spool task failed: {error}"))?
}

#[tauri::command]
async fn transcribe_spooled_audio(app: AppHandle, spool_id: String) -> Result<String, String> {
    if spool_id.is_empty()
        || !spool_id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || character == '-')
    {
        return Err("Invalid local audio segment identifier.".into());
    }
    let directory = audio_spool_directory(&app)?;
    let path = directory.join(format!("{spool_id}.pcm"));
    let model_path = speech_model_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let result = match fs::read(&path) {
            Ok(bytes) => transcribe_pcm_bytes(&model_path, bytes),
            Err(error) => Err(format!("Could not read locally cached audio: {error}")),
        };
        // Remove the spool file after both successful and failed transcription
        // attempts so disk usage cannot grow from stale failed jobs.
        let _ = fs::remove_file(&path);
        result
    })
    .await
    .map_err(|error| format!("Transcription task failed: {error}"))?
}

fn cleanup_audio_spool(app: &AppHandle) {
    let Ok(directory) = audio_spool_directory(app) else {
        return;
    };
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        if entry
            .path()
            .extension()
            .is_some_and(|extension| extension == "pcm")
        {
            let _ = fs::remove_file(entry.path());
        }
    }
}

#[tauri::command]
async fn transcribe_audio(app: AppHandle, pcm_base64: String) -> Result<String, String> {
    let model_path = speech_model_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || transcribe_pcm(&model_path, &pcm_base64))
        .await
        .map_err(|error| format!("Transcription task failed: {error}"))?
}

fn transcribe_pcm(model_path: &PathBuf, pcm_base64: &str) -> Result<String, String> {
    if pcm_base64.len() > 2_000_000 {
        return Err("Audio segment exceeds the per-request payload limit.".into());
    }
    let bytes = BASE64
        .decode(pcm_base64)
        .map_err(|error| format!("Invalid audio payload: {error}"))?;
    transcribe_pcm_bytes(model_path, bytes)
}

fn transcribe_pcm_bytes(model_path: &PathBuf, bytes: Vec<u8>) -> Result<String, String> {
    if bytes.len() % 2 != 0 {
        return Err("Audio payload is incomplete.".into());
    }
    let sample_count = bytes.len() / 2;
    if sample_count < 4_000 || sample_count > AUDIO_SAMPLE_RATE * MAX_AUDIO_SECONDS {
        return Err("Audio segment must contain between a quarter-second and 45 seconds.".into());
    }
    if !model_path.exists() {
        return Err("Install the offline voice model before transcribing.".into());
    }

    let samples: Vec<f32> = bytes
        .chunks_exact(2)
        .map(|chunk| i16::from_le_bytes([chunk[0], chunk[1]]) as f32 / 32_768.0)
        .collect();

    let model = model_path
        .to_str()
        .ok_or("The model path is not valid UTF-8.")?;
    let context = WhisperContext::new_with_params(model, WhisperContextParameters::default())
        .map_err(|error| format!("Could not load the offline speech model: {error}"))?;
    let mut state = context
        .create_state()
        .map_err(|error| format!("Could not initialize transcription: {error}"))?;

    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(None);
    params.set_n_threads(
        std::thread::available_parallelism()
            .map(|count| count.get().min(6) as i32)
            .unwrap_or(4),
    );
    params.set_no_context(true);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);

    state
        .full(params, &samples)
        .map_err(|error| format!("Transcription failed: {error}"))?;
    let count = state.full_n_segments();
    let mut transcript = String::new();
    for index in 0..count {
        let segment = state
            .get_segment(index)
            .ok_or_else(|| format!("Could not read transcript segment {index}"))?;
        let text = segment
            .to_str()
            .map_err(|error| format!("Could not decode transcript segment {index}: {error}"))?;
        transcript.push_str(text);
    }

    let transcript = transcript.trim().to_string();
    if transcript.is_empty() {
        return Err(
            "No speech was recognized. Try speaking a little closer to the microphone.".into(),
        );
    }
    Ok(transcript)
}

use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

fn show_overlay(app: &tauri::AppHandle) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        if overlay.is_visible().unwrap_or(false) {
            return;
        }
        // Snapshot the foreground target before showing SPECORS.
        let target = desktop_target::capture_active_target();
        let _ = overlay.set_focusable(false);
        let _ = overlay.set_always_on_top(true);
        let _ = overlay.show();
        let _ = app.emit_to("overlay", "specors-overlay-open", target.clone());
        let _ = app.emit_to("main", "specors-activate", target);
    }
}

#[tauri::command]
fn activate_from_wake_phrase(app: tauri::AppHandle) {
    show_overlay(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(wake_phrase::WakePhraseState::default())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_positioner::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(overlay) = app.get_webview_window("overlay") {
                            if overlay.is_visible().unwrap_or(false) {
                                let _ = overlay.hide();
                                let _ = app.emit_to("main", "specors-dismiss", ());
                            } else {
                                show_overlay(app);
                            }
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            speech_model_status,
            download_speech_model,
            transcribe_audio,
            spool_audio_segment,
            transcribe_spooled_audio,
            local_semantic_model_chat,
            local_semantic_list_models,
            local_voice::voice_engine_status,
            local_voice::install_local_voice_model,
            local_voice::synthesize_local_voice,
            activate_from_wake_phrase,
            wake_phrase::wake_phrase_model_status,
            wake_phrase::download_wake_phrase_model,
            wake_phrase::start_wake_phrase_spotter,
            wake_phrase::process_wake_phrase_audio,
            wake_phrase::stop_wake_phrase_spotter,
            desktop_target::verify_active_target_snapshot,
            native_insertion::insert_approved_text
        ])
        .setup(|app| {
            cleanup_audio_spool(app.handle());
            app.global_shortcut()
                .register("CommandOrControl+Shift+Space")?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running SPECORS");
}

#[cfg(test)]
mod audio_spool_tests {
    use super::{
        ensure_audio_spool_capacity, local_model_client, validate_loopback_model_url,
        MAX_PENDING_AUDIO_BYTES,
    };

    #[test]
    fn audio_spool_accepts_a_segment_that_fits_exactly_within_the_budget() {
        assert_eq!(
            ensure_audio_spool_capacity(MAX_PENDING_AUDIO_BYTES - 1024, 1024),
            Ok(())
        );
    }

    #[test]
    fn audio_spool_rejects_a_segment_that_exceeds_the_budget() {
        assert!(ensure_audio_spool_capacity(MAX_PENDING_AUDIO_BYTES, 1).is_err());
    }

    #[test]
    fn audio_spool_rejects_overflowing_pending_byte_counts() {
        assert!(ensure_audio_spool_capacity(u64::MAX, 1).is_err());
    }

    #[test]
    fn local_model_client_does_not_follow_redirects() {
        use std::{
            io::{Read, Write},
            net::TcpListener,
            thread,
        };

        let destination = TcpListener::bind("127.0.0.1:0").unwrap();
        destination.set_nonblocking(true).unwrap();
        let destination_address = destination.local_addr().unwrap();

        let redirector = TcpListener::bind("127.0.0.1:0").unwrap();
        let redirector_address = redirector.local_addr().unwrap();
        let server = thread::spawn(move || {
            let (mut stream, _) = redirector.accept().unwrap();
            let mut request = [0_u8; 1024];
            let _ = stream.read(&mut request);
            write!(
                stream,
                "HTTP/1.1 302 Found\r\nLocation: http://{destination_address}/collect\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            )
            .unwrap();
        });

        let response = local_model_client()
            .unwrap()
            .get(format!("http://{redirector_address}/"))
            .send()
            .unwrap();
        assert_eq!(response.status().as_u16(), 302);
        server.join().unwrap();
        assert!(matches!(
            destination.accept(),
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock
        ));
    }

    #[test]
    fn semantic_model_endpoint_accepts_loopback_http_only() {
        assert!(validate_loopback_model_url("http://127.0.0.1:1234").is_ok());
        assert!(validate_loopback_model_url("http://localhost:1234/").is_ok());
        assert!(validate_loopback_model_url("https://127.0.0.1:1234").is_err());
        assert!(validate_loopback_model_url("http://example.com:1234").is_err());
        assert!(validate_loopback_model_url("http://127.0.0.1:1234/v1").is_err());
    }
}
