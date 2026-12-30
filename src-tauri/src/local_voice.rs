use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use bzip2::read::BzDecoder;
use sha2::{Digest, Sha256};
use sherpa_onnx::{
    GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsKokoroModelConfig,
    OfflineTtsModelConfig,
};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};

const MODEL_DIRECTORY: &str = "models/kokoro-en-v0_19";
const MAX_TEXT_BYTES: usize = 4_000;
const MAX_AUDIO_SECONDS: usize = 90;
const SAMPLE_RATE: u32 = 24_000;
const GEORGE_SPEAKER_ID: i32 = 9;
const MODEL_ARCHIVE_URL: &str =
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2";
// Pinned from a published local measurement of this exact upstream asset; not a maintainer-signed checksum.
const MODEL_ARCHIVE_SHA256: &str =
    "912804855a04745fa77a30be545b3f9a5d15c4d66db00b88cbcd4921df605ac7";
const MODEL_ARCHIVE_BYTES: u64 = 319_625_534;
const MAX_MODEL_ARCHIVE_BYTES: u64 = 350 * 1024 * 1024;
const MAX_EXTRACTED_BYTES: u64 = 400 * 1024 * 1024;

static ENGINE: OnceLock<Mutex<Option<OfflineTts>>> = OnceLock::new();

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceEngineStatus {
    installed: bool,
    voice_id: &'static str,
    speaker_id: i32,
    sample_rate: u32,
    model_directory: &'static str,
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct VoiceInstallProgress {
    phase: &'static str,
    percent: u8,
    message: String,
}

fn emit_install_progress(app: &AppHandle, phase: &'static str, percent: u8, message: &str) {
    let _ = app.emit(
        "voice-model-install-progress",
        VoiceInstallProgress {
            phase,
            percent,
            message: message.to_string(),
        },
    );
}

fn safe_archive_file_path(path: &Path) -> Option<&str> {
    let components: Vec<_> = path.components().collect();
    if components.len() != 2 {
        return None;
    }
    match (&components[0], &components[1]) {
        (Component::Normal(root), Component::Normal(file)) if *root == "kokoro-en-v0_19" => {
            file.to_str()
        }
        _ => None,
    }
}

fn extract_verified_model(archive_path: &Path, staging: &Path) -> Result<(), String> {
    fs::create_dir_all(staging)
        .map_err(|error| format!("Could not create model staging directory: {error}"))?;
    let archive_file = File::open(archive_path)
        .map_err(|error| format!("Could not open downloaded model: {error}"))?;
    let decoder = BzDecoder::new(archive_file);
    let mut archive = tar::Archive::new(decoder);
    let entries = archive
        .entries()
        .map_err(|error| format!("Invalid model archive: {error}"))?;
    let mut seen_model = false;
    let mut seen_voices = false;
    let mut seen_tokens = false;
    let mut seen_license = false;
    let mut extracted_total = 0_u64;

    for entry_result in entries {
        let mut entry =
            entry_result.map_err(|error| format!("Could not read model archive entry: {error}"))?;
        if !entry.header().entry_type().is_file() {
            continue;
        }
        let entry_path = entry
            .path()
            .map_err(|error| format!("Invalid model archive path: {error}"))?;
        let Some(name) = safe_archive_file_path(&entry_path).map(str::to_owned) else {
            continue;
        };
        drop(entry_path);
        let limit = match name.as_str() {
            "model.onnx" => 380 * 1024 * 1024,
            "voices.bin" => 16 * 1024 * 1024,
            "tokens.txt" => 1024 * 1024,
            "LICENSE" => 256 * 1024,
            "README.md" => 64 * 1024,
            _ => continue,
        };
        let declared_size = entry.size();
        if declared_size == 0 || declared_size > limit {
            return Err(format!("Model archive entry {name} has an invalid size."));
        }
        extracted_total = extracted_total.saturating_add(declared_size);
        if extracted_total > MAX_EXTRACTED_BYTES {
            return Err("Model archive expands beyond the allowed installation size.".into());
        }
        let destination = staging.join(&name);
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&destination)
            .map_err(|error| format!("Could not create model asset {name}: {error}"))?;
        let mut bounded = (&mut entry).take(limit + 1);
        let copied = std::io::copy(&mut bounded, &mut output)
            .map_err(|error| format!("Could not extract model asset {name}: {error}"))?;
        if copied != declared_size || copied > limit {
            return Err(format!(
                "Model archive entry {name} did not match its declared size."
            ));
        }
        output
            .sync_all()
            .map_err(|error| format!("Could not flush model asset {name}: {error}"))?;
        match name.as_str() {
            "model.onnx" => seen_model = true,
            "voices.bin" => seen_voices = true,
            "tokens.txt" => seen_tokens = true,
            "LICENSE" => seen_license = true,
            _ => {}
        }
    }

    if !(seen_model && seen_voices && seen_tokens && seen_license) {
        return Err(
            "The upstream archive is missing a required model file or its LICENSE notice.".into(),
        );
    }
    Ok(())
}

fn install_model(app: AppHandle) -> Result<VoiceEngineStatus, String> {
    let directory = model_directory(&app)?;
    if model_is_installed(&directory) {
        return voice_engine_status(app);
    }
    if ENGINE
        .get()
        .and_then(|engine| engine.lock().ok())
        .is_some_and(|engine| engine.is_some())
    {
        return Err(
            "The voice engine is already loaded. Restart SPECORS before reinstalling its model."
                .into(),
        );
    }

    let root = directory
        .parent()
        .ok_or_else(|| "Invalid model directory.".to_string())?;
    fs::create_dir_all(root)
        .map_err(|error| format!("Could not create model directory: {error}"))?;
    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|error| format!("Could not locate app cache: {error}"))?;
    fs::create_dir_all(&cache)
        .map_err(|error| format!("Could not create model download cache: {error}"))?;
    let archive_path = cache.join("kokoro-en-v0_19.tar.bz2.part");
    let staging = root.join(".kokoro-en-v0_19-installing");
    let _ = fs::remove_file(&archive_path);
    let _ = fs::remove_dir_all(&staging);

    let result = (|| {
        emit_install_progress(
            &app,
            "download",
            0,
            "Connecting to the official model release…",
        );
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(900))
            .build()
            .map_err(|error| format!("Could not create model downloader: {error}"))?;
        let mut response = client
            .get(MODEL_ARCHIVE_URL)
            .send()
            .map_err(|error| format!("Model download failed: {error}"))?
            .error_for_status()
            .map_err(|error| format!("Model release returned an error: {error}"))?;
        if response
            .content_length()
            .is_some_and(|length| length != MODEL_ARCHIVE_BYTES)
        {
            return Err("The model server reported an unexpected archive size.".into());
        }
        let mut output = File::create(&archive_path)
            .map_err(|error| format!("Could not create temporary model archive: {error}"))?;
        let mut hasher = Sha256::new();
        let mut downloaded = 0_u64;
        let mut buffer = [0_u8; 64 * 1024];
        loop {
            let count = response
                .read(&mut buffer)
                .map_err(|error| format!("Model download was interrupted: {error}"))?;
            if count == 0 {
                break;
            }
            downloaded = downloaded.saturating_add(count as u64);
            if downloaded > MAX_MODEL_ARCHIVE_BYTES || downloaded > MODEL_ARCHIVE_BYTES {
                return Err(
                    "The model server sent more data than the pinned release asset.".into(),
                );
            }
            hasher.update(&buffer[..count]);
            output
                .write_all(&buffer[..count])
                .map_err(|error| format!("Could not save model download: {error}"))?;
            let percent = ((downloaded.saturating_mul(70)) / MODEL_ARCHIVE_BYTES).min(70) as u8;
            emit_install_progress(
                &app,
                "download",
                percent,
                "Downloading the Kokoro voice model…",
            );
        }
        output
            .sync_all()
            .map_err(|error| format!("Could not flush model download: {error}"))?;
        let digest = format!("{:x}", hasher.finalize());
        if downloaded != MODEL_ARCHIVE_BYTES || digest != MODEL_ARCHIVE_SHA256 {
            return Err(
                "Model integrity verification failed. The incomplete download has been rejected."
                    .into(),
            );
        }

        emit_install_progress(&app, "verify", 72, "Model archive integrity verified.");
        extract_verified_model(&archive_path, &staging)?;
        emit_install_progress(
            &app,
            "extract",
            92,
            "Checking extracted model assets and license…",
        );
        if directory.exists() {
            fs::remove_dir_all(&directory).map_err(|error| {
                format!("Could not replace an incomplete previous model install: {error}")
            })?;
        }
        fs::rename(&staging, &directory)
            .map_err(|error| format!("Could not activate the verified local model: {error}"))?;
        emit_install_progress(
            &app,
            "complete",
            100,
            "Dedicated SPECORS voice model installed.",
        );
        voice_engine_status(app.clone())
    })();

    let _ = fs::remove_file(&archive_path);
    if result.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    result
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SynthesizedSpeech {
    audio_base64: String,
    mime_type: &'static str,
    sample_rate: u32,
    duration_ms: u64,
    voice_id: &'static str,
}

fn model_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate SPECORS app data: {error}"))?;
    Ok(root.join(MODEL_DIRECTORY))
}

fn required_model_files(directory: &PathBuf) -> [PathBuf; 3] {
    [
        directory.join("model.onnx"),
        directory.join("voices.bin"),
        directory.join("tokens.txt"),
    ]
}

fn model_is_installed(directory: &PathBuf) -> bool {
    let files = required_model_files(directory);
    let assets_present = files.iter().all(|path| {
        fs::metadata(path).is_ok_and(|metadata| metadata.is_file() && metadata.len() > 0)
    });
    let license_present = fs::metadata(directory.join("LICENSE"))
        .is_ok_and(|metadata| metadata.is_file() && metadata.len() > 0);
    assets_present && license_present
}

#[tauri::command]
pub fn voice_engine_status(app: AppHandle) -> Result<VoiceEngineStatus, String> {
    let directory = model_directory(&app)?;
    Ok(VoiceEngineStatus {
        installed: model_is_installed(&directory),
        voice_id: "bm_george",
        speaker_id: GEORGE_SPEAKER_ID,
        sample_rate: SAMPLE_RATE,
        model_directory: MODEL_DIRECTORY,
    })
}

fn create_engine(directory: &PathBuf) -> Result<OfflineTts, String> {
    if !model_is_installed(directory) {
        return Err(format!(
            "The dedicated SPECORS voice is not installed. Place the verified Kokoro model files in the app data directory: {}",
            directory.display()
        ));
    }

    let files = required_model_files(directory);
    let model = OfflineTtsModelConfig {
        kokoro: OfflineTtsKokoroModelConfig {
            model: Some(files[0].to_string_lossy().into_owned()),
            voices: Some(files[1].to_string_lossy().into_owned()),
            tokens: Some(files[2].to_string_lossy().into_owned()),
            ..Default::default()
        },
        num_threads: std::thread::available_parallelism()
            .map(|count| count.get().clamp(1, 4) as i32)
            .unwrap_or(2),
        debug: false,
        provider: Some("cpu".to_string()),
        ..Default::default()
    };
    let config = OfflineTtsConfig {
        model,
        max_num_sentences: 2,
        ..Default::default()
    };
    OfflineTts::create(&config)
        .ok_or_else(|| "Kokoro could not initialize its local voice model.".to_string())
}

fn wav_bytes(samples: &[f32], sample_rate: u32) -> Result<Vec<u8>, String> {
    if samples.is_empty() || samples.len() > sample_rate as usize * MAX_AUDIO_SECONDS {
        return Err("Generated voice audio is empty or exceeds the playback limit.".into());
    }

    let data_bytes = u32::try_from(samples.len().saturating_mul(2))
        .map_err(|_| "Generated voice audio is too large.".to_string())?;
    let mut output = Vec::with_capacity(44 + data_bytes as usize);
    output.extend_from_slice(b"RIFF");
    output.extend_from_slice(&(36_u32 + data_bytes).to_le_bytes());
    output.extend_from_slice(b"WAVEfmt ");
    output.extend_from_slice(&16_u32.to_le_bytes());
    output.extend_from_slice(&1_u16.to_le_bytes());
    output.extend_from_slice(&1_u16.to_le_bytes());
    output.extend_from_slice(&sample_rate.to_le_bytes());
    output.extend_from_slice(&(sample_rate * 2).to_le_bytes());
    output.extend_from_slice(&2_u16.to_le_bytes());
    output.extend_from_slice(&16_u16.to_le_bytes());
    output.extend_from_slice(b"data");
    output.extend_from_slice(&data_bytes.to_le_bytes());

    for sample in samples {
        let bounded = sample.clamp(-1.0, 1.0);
        let pcm = (bounded * i16::MAX as f32).round() as i16;
        output.extend_from_slice(&pcm.to_le_bytes());
    }
    Ok(output)
}

fn synthesize(
    directory: PathBuf,
    text: String,
    speed: f32,
    speaker_id: i32,
) -> Result<SynthesizedSpeech, String> {
    if text.trim().is_empty() || text.len() > MAX_TEXT_BYTES {
        return Err("Speech text must contain 1–4,000 UTF-8 bytes.".into());
    }
    if !speed.is_finite() || !(0.7..=1.3).contains(&speed) {
        return Err("Speaking speed must be between 0.7× and 1.3×.".into());
    }
    if speaker_id != GEORGE_SPEAKER_ID {
        return Err("Only the configured SPECORS voice is enabled in this build.".into());
    }

    let engine_lock = ENGINE.get_or_init(|| Mutex::new(None));
    let mut cached = engine_lock
        .lock()
        .map_err(|_| "The local voice engine is unavailable.".to_string())?;
    if cached.is_none() {
        *cached = Some(create_engine(&directory)?);
    }
    let engine = cached
        .as_ref()
        .ok_or_else(|| "The local voice engine could not be initialized.".to_string())?;

    let config = GenerationConfig {
        sid: speaker_id,
        speed,
        ..Default::default()
    };
    let audio = engine
        .generate_with_config(&text, &config, None::<fn(&[f32], f32) -> bool>)
        .ok_or_else(|| "Kokoro could not synthesize this speech.".to_string())?;
    let sample_rate = u32::try_from(audio.sample_rate())
        .map_err(|_| "The voice engine returned an invalid sample rate.".to_string())?;
    if sample_rate != SAMPLE_RATE {
        return Err(format!("Unexpected Kokoro sample rate: {sample_rate} Hz."));
    }
    let samples = audio.samples();
    let duration_ms = (samples.len() as u64).saturating_mul(1000) / sample_rate as u64;
    let wav = wav_bytes(samples, sample_rate)?;
    Ok(SynthesizedSpeech {
        audio_base64: BASE64.encode(wav),
        mime_type: "audio/wav",
        sample_rate,
        duration_ms,
        voice_id: "bm_george",
    })
}

#[tauri::command]
pub async fn install_local_voice_model(app: AppHandle) -> Result<VoiceEngineStatus, String> {
    tauri::async_runtime::spawn_blocking(move || install_model(app))
        .await
        .map_err(|error| format!("Voice model installation task failed: {error}"))?
}

#[tauri::command]
pub async fn synthesize_local_voice(
    app: AppHandle,
    text: String,
    speed: f32,
    speaker_id: Option<i32>,
) -> Result<SynthesizedSpeech, String> {
    let directory = model_directory(&app)?;
    let speaker_id = speaker_id.unwrap_or(GEORGE_SPEAKER_ID);
    tauri::async_runtime::spawn_blocking(move || synthesize(directory, text, speed, speaker_id))
        .await
        .map_err(|error| format!("Local voice synthesis task failed: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::{wav_bytes, MAX_TEXT_BYTES, SAMPLE_RATE};

    #[test]
    fn wav_writer_emits_a_valid_pcm16_header() {
        let bytes = wav_bytes(&[0.0, 0.5, -0.5], SAMPLE_RATE).unwrap();
        assert_eq!(&bytes[0..4], b"RIFF");
        assert_eq!(&bytes[8..12], b"WAVE");
        assert_eq!(&bytes[12..16], b"fmt ");
        assert_eq!(&bytes[36..40], b"data");
        assert_eq!(u32::from_le_bytes(bytes[40..44].try_into().unwrap()), 6);
        assert_eq!(bytes.len(), 50);
    }

    #[test]
    fn wav_writer_rejects_empty_and_oversized_audio() {
        assert!(wav_bytes(&[], SAMPLE_RATE).is_err());
        assert!(wav_bytes(&vec![0.0; SAMPLE_RATE as usize * 91], SAMPLE_RATE).is_err());
    }

    #[test]
    fn archive_path_accepts_only_expected_root_assets() {
        use super::safe_archive_file_path;
        use std::path::Path;
        assert_eq!(
            safe_archive_file_path(Path::new("kokoro-en-v0_19/model.onnx")),
            Some("model.onnx")
        );
        assert_eq!(
            safe_archive_file_path(Path::new("kokoro-en-v0_19/LICENSE")),
            Some("LICENSE")
        );
        assert_eq!(safe_archive_file_path(Path::new("../model.onnx")), None);
        assert_eq!(
            safe_archive_file_path(Path::new("kokoro-en-v0_19/../../model.onnx")),
            None
        );
        assert_eq!(safe_archive_file_path(Path::new("other/model.onnx")), None);
        assert_eq!(
            safe_archive_file_path(Path::new("kokoro-en-v0_19/espeak-ng-data/file")),
            None
        );
    }

    #[test]
    fn speech_text_limit_is_bounded() {
        assert_eq!(MAX_TEXT_BYTES, 4_000);
    }
}
