use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use sherpa_onnx::{
    GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsKokoroModelConfig,
    OfflineTtsModelConfig,
};
use std::{
    fs,
    io::Cursor,
    path::PathBuf,
    sync::{Mutex, OnceLock},
};
use tauri::{AppHandle, Manager};

const MODEL_DIRECTORY: &str = "models/kokoro-en-v0_19";
const MAX_TEXT_BYTES: usize = 4_000;
const MAX_AUDIO_SECONDS: usize = 90;
const SAMPLE_RATE: u32 = 24_000;
const GEORGE_SPEAKER_ID: i32 = 9;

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
    let root = app.path().app_data_dir()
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
    files.iter().all(|path| {
        fs::metadata(path).is_ok_and(|metadata| metadata.is_file() && metadata.len() > 0)
    })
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
    let mut cached = engine_lock.lock()
        .map_err(|_| "The local voice engine is unavailable.".to_string())?;
    if cached.is_none() {
        *cached = Some(create_engine(&directory)?);
    }
    let engine = cached.as_ref()
        .ok_or_else(|| "The local voice engine could not be initialized.".to_string())?;

    let config = GenerationConfig {
        sid: speaker_id,
        speed,
        ..Default::default()
    };
    let audio = engine.generate_with_config(&text, &config, None::<fn(&[f32], f32) -> bool>)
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
    fn speech_text_limit_is_bounded() {
        assert_eq!(MAX_TEXT_BYTES, 4_000);
    }
}
