use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::PathBuf,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_positioner::{Position, WindowExt};

mod desktop_target;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const SPEECH_MODEL_URL: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin";
const SPEECH_MODEL_SHA256: &str =
    "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";
const MAX_AUDIO_SECONDS: usize = 45;
const AUDIO_SAMPLE_RATE: usize = 16_000;
const MAX_MODEL_BYTES: u64 = 100 * 1024 * 1024;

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
fn speech_model_status(app: AppHandle) -> Result<SpeechModelStatus, String> {
    let path = speech_model_path(&app)?;
    let metadata = fs::metadata(&path).ok();
    let size_bytes = metadata.map(|item| item.len());
    let installed = size_bytes.is_some_and(|size| size > 50 * 1024 * 1024)
        && verify_model_file(&path);
    Ok(SpeechModelStatus {
        installed,
        size_bytes,
    })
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
        .invoke_handler(tauri::generate_handler![speech_model_status, download_speech_model, transcribe_audio, desktop_target::verify_active_target_snapshot])
        .setup(|app| {
            app.global_shortcut()
                .register("CommandOrControl+Shift+Space")?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running SPECORS");
}
