use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::PathBuf,
    sync::{atomic::{AtomicU64, Ordering}, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_positioner::{Position, WindowExt};

mod desktop_target;
mod native_insertion;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const SPEECH_MODEL_URL: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin";
const SPEECH_MODEL_SHA256: &str =
    "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";
const SEMANTIC_MODEL_URL: &str =
    "https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf";
const SEMANTIC_MODEL_SHA256: &str =
    "d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5";
const MAX_SEMANTIC_MODEL_BYTES: u64 = 1_500_000_000;
// Prevent concurrent installers from racing over the shared partial file.
static SEMANTIC_MODEL_INSTALL_LOCK: Mutex<()> = Mutex::new(());
const MAX_AUDIO_SECONDS: usize = 45;
const AUDIO_SAMPLE_RATE: usize = 16_000;
const MAX_MODEL_BYTES: u64 = 100 * 1024 * 1024;
const MAX_AUDIO_SEGMENT_BYTES: usize = 2_000_000;
const MAX_PENDING_AUDIO_BYTES: u64 = 4 * 1024 * 1024;
static AUDIO_SPOOL_SEQUENCE: AtomicU64 = AtomicU64::new(0);
// Serialize quota checks and writes so concurrent capture callbacks cannot
// race past the global pending-audio disk budget.
static AUDIO_SPOOL_LOCK: Mutex<()> = Mutex::new(());

fn ensure_audio_spool_capacity(pending_bytes: u64, incoming_bytes: usize) -> Result<(), &'static str> {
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

#[tauri::command]
async fn speech_model_status(app: AppHandle) -> Result<SpeechModelStatus, String> {
    let path = speech_model_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let metadata = fs::metadata(&path).ok();
        let size_bytes = metadata.map(|item| item.len());
        let installed = size_bytes.is_some_and(|size| size > 50 * 1024 * 1024)
            && verify_model_file(&path);
        Ok(SpeechModelStatus { installed, size_bytes })
    })
    .await
    .map_err(|error| format!("Speech model status task failed: {error}"))?
}

#[tauri::command]
async fn download_speech_model(app: AppHandle) -> Result<(), String> {
    let path = speech_model_path(&app)?;
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        download_model(&path, &progress_app)
    })
    .await
    .map_err(|error| format!("Model download task failed: {error}"))?
}

fn verify_model_file(path: &PathBuf) -> bool {
    let Ok(mut file) = File::open(path) else { return false; };
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let Ok(count) = file.read(&mut buffer) else { return false; };
        if count == 0 { break; }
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
    fs::create_dir_all(directory).map_err(|error| format!("Could not create model directory: {error}"))?;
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

    if response.content_length().is_some_and(|size| size > MAX_MODEL_BYTES) {
        return Err("The speech model download exceeded the allowed size.".into());
    }

    let expected_size = response.content_length();
    let mut file = File::create(&partial).map_err(|error| format!("Could not create model file: {error}"))?;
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

    file.sync_all().map_err(|error| format!("Could not finalize model file: {error}"))?;
    let actual_hash = format!("{:x}", hasher.finalize());
    if actual_hash != SPEECH_MODEL_SHA256 {
        let _ = fs::remove_file(&partial);
        return Err("The downloaded model failed its SHA-256 integrity check.".into());
    }

    drop(file);
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("Could not replace old speech model: {error}"))?;
    }
    fs::rename(&partial, path).map_err(|error| format!("Could not install speech model: {error}"))?;
    let _ = app.emit("speech-model-progress", 100_u8);
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SemanticModelStatus {
    installed: bool,
    size_bytes: Option<u64>,
    model_path: String,
}

fn semantic_model_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate app data directory: {error}"))?;
    Ok(directory.join("models").join("qwen3-1.7b-q4_k_m.gguf"))
}

fn verify_semantic_model_file(path: &PathBuf) -> bool {
    let Ok(mut file) = File::open(path) else { return false; };
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let Ok(count) = file.read(&mut buffer) else { return false; };
        if count == 0 { break; }
        hasher.update(&buffer[..count]);
    }
    format!("{:x}", hasher.finalize()) == SEMANTIC_MODEL_SHA256
}

#[tauri::command]
async fn semantic_model_status(app: AppHandle) -> Result<SemanticModelStatus, String> {
    let path = semantic_model_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let metadata = fs::metadata(&path).ok();
        let size_bytes = metadata.map(|item| item.len());
        let installed = size_bytes.is_some_and(|size| {
            size > 1_000_000_000 && size <= MAX_SEMANTIC_MODEL_BYTES
        }) && verify_semantic_model_file(&path);
        Ok(SemanticModelStatus {
            installed,
            size_bytes,
            model_path: path.to_string_lossy().into_owned(),
        })
    })
    .await
    .map_err(|error| format!("Semantic model status task failed: {error}"))?
}

#[tauri::command]
async fn download_semantic_model(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        download_semantic_model_file(&semantic_model_path(&app)?, &app)
    })
    .await
    .map_err(|error| format!("Semantic model download task failed: {error}"))?
}

fn download_semantic_model_file(path: &PathBuf, app: &AppHandle) -> Result<(), String> {
    let _install_guard = SEMANTIC_MODEL_INSTALL_LOCK
        .lock()
        .map_err(|_| "The local prompt model installer is temporarily unavailable.")?;
    let backup = path.with_extension("gguf.backup");
    // Recover a prior install interrupted between moving the old model aside
    // and promoting the newly verified file.
    if !path.exists() && backup.exists() {
        fs::rename(&backup, path)
            .map_err(|error| format!("Could not recover the previous local prompt model: {error}"))?;
    }
    if path.exists()
        && fs::metadata(path)
            .ok()
            .is_some_and(|metadata| metadata.len() > 1_000_000_000 && metadata.len() <= MAX_SEMANTIC_MODEL_BYTES)
        && verify_semantic_model_file(path)
    {
        let _ = app.emit("semantic-model-progress", 100_u8);
        return Ok(());
    }

    let directory = path.parent().ok_or("Invalid semantic model directory")?;
    fs::create_dir_all(directory)
        .map_err(|error| format!("Could not create semantic model directory: {error}"))?;
    let partial = path.with_extension("gguf.part");
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(30))
        .timeout(Duration::from_secs(1_800))
        .build()
        .map_err(|error| format!("Could not create semantic model download client: {error}"))?;
    let mut response = client
        .get(SEMANTIC_MODEL_URL)
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(|error| format!("Could not download the local prompt model: {error}"))?;

    if response.content_length().is_some_and(|size| size > MAX_SEMANTIC_MODEL_BYTES) {
        return Err("The local prompt model exceeds the allowed download size.".into());
    }

    let expected_size = response.content_length();
    let mut file = File::create(&partial)
        .map_err(|error| format!("Could not create local prompt model file: {error}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 256 * 1024];
    let mut downloaded = 0_u64;
    let _ = app.emit("semantic-model-progress", 0_u8);

    loop {
        let count = match response.read(&mut buffer) {
            Ok(count) => count,
            Err(error) => {
                drop(file);
                let _ = fs::remove_file(&partial);
                return Err(format!("Local prompt model download was interrupted: {error}"));
            }
        };
        if count == 0 { break; }
        downloaded = downloaded.saturating_add(count as u64);
        if downloaded > MAX_SEMANTIC_MODEL_BYTES {
            drop(file);
            let _ = fs::remove_file(&partial);
            return Err("The local prompt model exceeded the allowed download size.".into());
        }
        hasher.update(&buffer[..count]);
        if let Err(error) = file.write_all(&buffer[..count]) {
            drop(file);
            let _ = fs::remove_file(&partial);
            return Err(format!("Could not save the local prompt model: {error}"));
        }

        let progress = expected_size
            .filter(|total| *total > 0)
            .map(|total| downloaded.saturating_mul(100) / total)
            .unwrap_or_else(|| downloaded.saturating_mul(100) / MAX_SEMANTIC_MODEL_BYTES)
            .min(99) as u8;
        let _ = app.emit("semantic-model-progress", progress);
    }

    if let Err(error) = file.sync_all() {
        drop(file);
        let _ = fs::remove_file(&partial);
        return Err(format!("Could not finalize the local prompt model: {error}"));
    }
    let actual_hash = format!("{:x}", hasher.finalize());
    if actual_hash != SEMANTIC_MODEL_SHA256 {
        drop(file);
        let _ = fs::remove_file(&partial);
        return Err("The local prompt model failed its SHA-256 integrity check.".into());
    }

    drop(file);

    // Preserve a previously installed model until the verified replacement is
    // in place. A failed rename must not destroy the working copy.
    if backup.exists() {
        fs::remove_file(&backup)
            .map_err(|error| format!("Could not clear stale model backup: {error}"))?;
    }
    let had_existing = path.exists();
    if had_existing {
        fs::rename(path, &backup)
            .map_err(|error| format!("Could not stage the existing local prompt model: {error}"))?;
    }
    if let Err(error) = fs::rename(&partial, path) {
        if had_existing {
            let _ = fs::rename(&backup, path);
        }
        let _ = fs::remove_file(&partial);
        return Err(format!("Could not install the local prompt model; previous model was preserved: {error}"));
    }
    if had_existing {
        let _ = fs::remove_file(&backup);
    }
    let _ = app.emit("semantic-model-progress", 100_u8);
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
        let entry = entry.map_err(|error| format!("Could not inspect audio cache entry: {error}"))?;
        if entry.path().extension().is_some_and(|extension| extension == "pcm") {
            pending_bytes = pending_bytes.saturating_add(
                entry.metadata().map(|metadata| metadata.len()).unwrap_or(0),
            );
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
    tauri::async_runtime::spawn_blocking(move || {
        write_spooled_audio_segment(&app, pcm_base64)
    })
    .await
    .map_err(|error| format!("Audio spool task failed: {error}"))?
}

#[tauri::command]
async fn transcribe_spooled_audio(app: AppHandle, spool_id: String) -> Result<String, String> {
    if spool_id.is_empty()
        || !spool_id.chars().all(|character| character.is_ascii_alphanumeric() || character == '-')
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
    let Ok(directory) = audio_spool_directory(app) else { return; };
    let Ok(entries) = fs::read_dir(directory) else { return; };
    for entry in entries.flatten() {
        if entry.path().extension().is_some_and(|extension| extension == "pcm") {
            let _ = fs::remove_file(entry.path());
        }
    }
}

#[tauri::command]
async fn transcribe_audio(app: AppHandle, pcm_base64: String) -> Result<String, String> {
    let model_path = speech_model_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        transcribe_pcm(&model_path, &pcm_base64)
    })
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
        return Err("No speech was recognized. Try speaking a little closer to the microphone.".into());
    }
    Ok(transcript)
}

use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_llama_crab::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(overlay) = app.get_webview_window("overlay") {
                            if overlay.is_visible().unwrap_or(false) {
                                let _ = overlay.hide();
                                let _ = app.emit_to("main", "specors-dismiss", ());
                            } else {
                                // Snapshot the foreground target before showing SPECORS.
                                let target = desktop_target::capture_active_target();
                                let _ = overlay.set_focusable(false);
                                let _ = overlay.set_always_on_top(true);
                                let _ = overlay.as_ref().window().move_window(Position::BottomCenter);
                                let _ = overlay.show();
                                let _ = app.emit_to("overlay", "specors-overlay-open", target.clone());
                                let _ = app.emit_to("main", "specors-activate", target);
                            }
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![speech_model_status, download_speech_model, semantic_model_status, download_semantic_model, transcribe_audio, spool_audio_segment, transcribe_spooled_audio, desktop_target::verify_active_target_snapshot, native_insertion::insert_approved_text])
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
    use super::{ensure_audio_spool_capacity, MAX_PENDING_AUDIO_BYTES};

    #[test]
    fn audio_spool_accepts_a_segment_that_fits_exactly_within_the_budget() {
        assert_eq!(ensure_audio_spool_capacity(MAX_PENDING_AUDIO_BYTES - 1024, 1024), Ok(()));
    }

    #[test]
    fn audio_spool_rejects_a_segment_that_exceeds_the_budget() {
        assert!(ensure_audio_spool_capacity(MAX_PENDING_AUDIO_BYTES, 1).is_err());
    }

    #[test]
    fn audio_spool_rejects_overflowing_pending_byte_counts() {
        assert!(ensure_audio_spool_capacity(u64::MAX, 1).is_err());
    }
}
