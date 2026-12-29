use bzip2::read::BzDecoder;
use sentencepiece_rs::SentencePieceProcessor;
use serde::Serialize;
use sherpa_onnx::{KeywordSpotter, KeywordSpotterConfig, OnlineStream};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};

const MODEL_ARCHIVE_URL: &str = "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2";
const MODEL_ARCHIVE_SHA256: &str =
    "f170013b4716e41b62b9bfd809687c207cef798ef9bc6534d524e17af9b6561a";
const MODEL_DIRECTORY: &str = "sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01";
const MAX_ARCHIVE_BYTES: usize = 24 * 1024 * 1024;
const SAMPLE_RATE: i32 = 16_000;
const MAX_FRAME_SAMPLES: usize = 8_192;
const WAKE_KEYWORD: &str = "HEY SPEC";

const MODEL_FILES: [&str; 5] = [
    "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
    "decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
    "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
    "tokens.txt",
    "bpe.model",
];

#[derive(Default)]
pub struct WakePhraseState {
    runtime: Mutex<Option<WakePhraseRuntime>>,
}

struct WakePhraseRuntime {
    spotter: KeywordSpotter,
    stream: OnlineStream,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WakePhraseModelStatus {
    installed: bool,
    model_directory: String,
}

fn model_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate the local model directory: {error}"))?;
    Ok(root.join("models").join(MODEL_DIRECTORY))
}

fn required_model_paths(directory: &Path) -> Vec<PathBuf> {
    MODEL_FILES
        .iter()
        .map(|file| directory.join(file))
        .collect()
}

fn build_keyword_buffer(bpe_model: &Path) -> Result<String, String> {
    let processor = SentencePieceProcessor::open(bpe_model)
        .map_err(|error| format!("Could not load the wake phrase tokenizer: {error}"))?;
    let pieces = processor
        .encode(WAKE_KEYWORD)
        .map_err(|error| format!("Could not tokenize the configured wake phrase: {error}"))?;
    if pieces.is_empty()
        || pieces
            .iter()
            .any(|piece| piece.is_empty() || piece == "<unk>")
    {
        return Err(
            "The configured wake phrase could not be represented by the model tokenizer.".into(),
        );
    }
    Ok(format!("{} @HEY_SPEC :2.0 #0.25\n", pieces.join(" ")))
}

fn model_is_installed(directory: &Path) -> bool {
    let paths = required_model_paths(directory);
    paths.len() == 5
        && paths.iter().all(|path| {
            fs::metadata(path).is_ok_and(|metadata| metadata.is_file() && metadata.len() > 256)
        })
}

fn sha256(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(bytes))
}

fn install_model(directory: &Path) -> Result<(), String> {
    if model_is_installed(directory) {
        return Ok(());
    }
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|error| format!("Could not initialize the wake model downloader: {error}"))?;
    let response = client
        .get(MODEL_ARCHIVE_URL)
        .send()
        .map_err(|error| format!("Could not download the English wake model: {error}"))?
        .error_for_status()
        .map_err(|error| format!("The wake model host returned an error: {error}"))?;
    if response
        .content_length()
        .is_some_and(|size| size > MAX_ARCHIVE_BYTES as u64)
    {
        return Err("The wake model archive exceeded its download limit.".into());
    }
    let mut limited = response.take(MAX_ARCHIVE_BYTES as u64 + 1);
    let mut archive_bytes = Vec::new();
    limited
        .read_to_end(&mut archive_bytes)
        .map_err(|error| format!("Could not read the wake model archive: {error}"))?;
    if archive_bytes.len() > MAX_ARCHIVE_BYTES || sha256(&archive_bytes) != MODEL_ARCHIVE_SHA256 {
        return Err("The downloaded wake model failed its SHA-256 integrity check.".into());
    }

    let parent = directory.parent().ok_or("Invalid wake model directory.")?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create model storage: {error}"))?;
    let staging = parent.join(format!("{MODEL_DIRECTORY}.installing"));
    if staging.exists() {
        fs::remove_dir_all(&staging)
            .map_err(|error| format!("Could not clear incomplete model install: {error}"))?;
    }
    fs::create_dir_all(&staging)
        .map_err(|error| format!("Could not create model staging directory: {error}"))?;

    let decoded = BzDecoder::new(archive_bytes.as_slice());
    let mut archive = tar::Archive::new(decoded);
    let wanted = MODEL_FILES;
    let mut extracted = 0usize;
    let entries = archive
        .entries()
        .map_err(|error| format!("Invalid wake model archive: {error}"))?;
    let mut seen = std::collections::HashSet::new();
    let mut total_extracted = 0u64;
    const MAX_TOTAL_EXTRACTED_BYTES: u64 = 10 * 1024 * 1024;
    const MAX_ONNX_BYTES: u64 = 8 * 1024 * 1024;
    const MAX_BPE_BYTES: u64 = 1024 * 1024;
    const MAX_TOKENS_BYTES: u64 = 64 * 1024;

    for entry in entries {
        let mut entry =
            entry.map_err(|error| format!("Could not read wake model archive entry: {error}"))?;
        let path = entry
            .path()
            .map_err(|error| format!("Invalid wake model path: {error}"))?;
        let components: Vec<_> = path.components().collect();
        if components.len() != 2 {
            continue;
        }
        let (std::path::Component::Normal(root), std::path::Component::Normal(file)) =
            (components[0], components[1])
        else {
            continue;
        };
        if root != MODEL_DIRECTORY {
            continue;
        }
        let Some(name) = file.to_str().map(str::to_owned) else {
            continue;
        };
        if !wanted.contains(&name.as_str()) {
            continue;
        }
        drop(path);

        // Only regular files under the exact expected archive root are accepted.
        // This rejects symlinks, hardlinks, devices, path traversal and nested paths.
        if !entry.header().entry_type().is_file() {
            let _ = fs::remove_dir_all(&staging);
            return Err(format!("Wake model entry {name} is not a regular file."));
        }
        if !seen.insert(name.clone()) {
            let _ = fs::remove_dir_all(&staging);
            return Err(format!(
                "Wake model archive contains duplicate file {name}."
            ));
        }

        let declared_size = entry
            .header()
            .entry_size()
            .map_err(|error| format!("Invalid size for wake model file {name}: {error}"))?;
        let file_limit = if name.ends_with(".onnx") {
            MAX_ONNX_BYTES
        } else if name == "bpe.model" {
            MAX_BPE_BYTES
        } else {
            MAX_TOKENS_BYTES
        };
        if declared_size == 0
            || declared_size > file_limit
            || total_extracted.saturating_add(declared_size) > MAX_TOTAL_EXTRACTED_BYTES
        {
            let _ = fs::remove_dir_all(&staging);
            return Err(format!(
                "Wake model file {name} exceeds its extraction size limit."
            ));
        }

        let destination = staging.join(&name);
        let mut output = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&destination)
            .map_err(|error| format!("Could not create model file {name}: {error}"))?;
        let mut bounded_entry = (&mut entry).take(declared_size + 1);
        let copied = std::io::copy(&mut bounded_entry, &mut output)
            .map_err(|error| format!("Could not extract model file {name}: {error}"))?;
        if copied != declared_size {
            let _ = fs::remove_dir_all(&staging);
            return Err(format!(
                "Wake model file {name} did not match its declared archive size."
            ));
        }
        output
            .flush()
            .map_err(|error| format!("Could not flush model file {name}: {error}"))?;
        total_extracted += copied;
        extracted += 1;
    }
    if seen.len() != MODEL_FILES.len() {
        let _ = fs::remove_dir_all(&staging);
        return Err("The wake model archive is missing one or more required files.".into());
    }
    if extracted != MODEL_FILES.len() || !model_is_installed(&staging) {
        let _ = fs::remove_dir_all(&staging);
        return Err("The wake model archive did not contain every required model file.".into());
    }

    if directory.exists() {
        fs::remove_dir_all(directory)
            .map_err(|error| format!("Could not replace the previous wake model: {error}"))?;
    }
    fs::rename(&staging, directory)
        .map_err(|error| format!("Could not finalize the wake model installation: {error}"))?;
    Ok(())
}

#[tauri::command]
pub fn wake_phrase_model_status(app: AppHandle) -> Result<WakePhraseModelStatus, String> {
    let directory = model_directory(&app)?;
    Ok(WakePhraseModelStatus {
        installed: model_is_installed(&directory),
        model_directory: MODEL_DIRECTORY.to_string(),
    })
}

#[tauri::command]
pub async fn download_wake_phrase_model(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let directory = model_directory(&app)?;
        install_model(&directory)
    })
    .await
    .map_err(|error| format!("Wake model installation task failed: {error}"))?
}

#[tauri::command]
pub fn start_wake_phrase_spotter(
    app: AppHandle,
    state: State<'_, WakePhraseState>,
) -> Result<(), String> {
    let directory = model_directory(&app)?;
    if !model_is_installed(&directory) {
        return Err(
            "Download the English wake phrase model before enabling standby listening.".into(),
        );
    }
    let mut config = KeywordSpotterConfig::default();
    config.model_config.transducer.encoder = Some(
        directory
            .join(MODEL_FILES[0])
            .to_string_lossy()
            .into_owned(),
    );
    config.model_config.transducer.decoder = Some(
        directory
            .join(MODEL_FILES[1])
            .to_string_lossy()
            .into_owned(),
    );
    config.model_config.transducer.joiner = Some(
        directory
            .join(MODEL_FILES[2])
            .to_string_lossy()
            .into_owned(),
    );
    config.model_config.tokens = Some(
        directory
            .join(MODEL_FILES[3])
            .to_string_lossy()
            .into_owned(),
    );
    config.model_config.modeling_unit = Some("bpe".to_string());
    config.model_config.bpe_vocab = Some(
        directory
            .join(MODEL_FILES[4])
            .to_string_lossy()
            .into_owned(),
    );
    config.model_config.provider = Some("cpu".to_string());
    config.model_config.num_threads = 1;
    config.keywords_buf = Some(build_keyword_buffer(&directory.join(MODEL_FILES[4]))?);
    config.keywords_score = 2.0;
    config.keywords_threshold = 0.25;

    let spotter = KeywordSpotter::create(&config)
        .ok_or_else(|| "The local wake phrase model could not be initialized.".to_string())?;
    let stream = spotter.create_stream();
    let mut runtime = state
        .runtime
        .lock()
        .map_err(|_| "Wake phrase state is unavailable.".to_string())?;
    *runtime = Some(WakePhraseRuntime { spotter, stream });
    Ok(())
}

#[tauri::command]
pub fn process_wake_phrase_audio(
    samples: Vec<f32>,
    state: State<'_, WakePhraseState>,
) -> Result<bool, String> {
    if samples.is_empty() || samples.len() > MAX_FRAME_SAMPLES {
        return Err("Wake phrase audio frame is empty or exceeds the frame limit.".into());
    }
    if samples.iter().any(|sample| !sample.is_finite()) {
        return Err("Wake phrase audio frame contains invalid samples.".into());
    }
    let mut runtime = state
        .runtime
        .lock()
        .map_err(|_| "Wake phrase state is unavailable.".to_string())?;
    let runtime = runtime
        .as_mut()
        .ok_or_else(|| "Wake phrase detection is not armed.".to_string())?;
    runtime.stream.accept_waveform(SAMPLE_RATE, &samples);
    while runtime.spotter.is_ready(&runtime.stream) {
        runtime.spotter.decode(&runtime.stream);
        if let Some(result) = runtime.spotter.get_result(&runtime.stream) {
            if result.keyword.eq_ignore_ascii_case(WAKE_KEYWORD) {
                runtime.spotter.reset(&runtime.stream);
                return Ok(true);
            }
        }
    }
    Ok(false)
}

#[tauri::command]
pub fn stop_wake_phrase_spotter(state: State<'_, WakePhraseState>) -> Result<(), String> {
    let mut runtime = state
        .runtime
        .lock()
        .map_err(|_| "Wake phrase state is unavailable.".to_string())?;
    *runtime = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        build_keyword_buffer, sha256, MAX_FRAME_SAMPLES, MODEL_ARCHIVE_SHA256, WAKE_KEYWORD,
    };
    use sherpa_onnx::{KeywordSpotter, KeywordSpotterConfig, Wave};

    #[test]
    fn archive_hash_is_well_formed_and_sha256_implementation_is_correct() {
        assert_eq!(MODEL_ARCHIVE_SHA256.len(), 64);
        assert!(MODEL_ARCHIVE_SHA256
            .chars()
            .all(|character| character.is_ascii_hexdigit()));
        assert_eq!(
            sha256(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn wake_keyword_is_exact_and_frame_limit_is_bounded() {
        assert_eq!(WAKE_KEYWORD, "HEY SPEC");
        assert_eq!(MAX_FRAME_SAMPLES, 8192);
    }

    #[test]
    fn custom_wake_phrase_is_tokenized_from_the_installed_model() {
        let Ok(directory) = std::env::var("SPECORS_KWS_MODEL_DIR") else {
            return;
        };
        let keywords = build_keyword_buffer(&std::path::PathBuf::from(directory).join("bpe.model"))
            .expect("the installed BPE model should tokenize HEY SPEC");
        let (tokens, metadata) = keywords
            .trim()
            .split_once(" @HEY_SPEC ")
            .expect("custom keyword metadata should follow the token sequence");
        assert!(!tokens.trim().is_empty());
        assert!(tokens.split_whitespace().all(|piece| !piece.is_empty()));
        assert_eq!(metadata, ":2.0 #0.25");
    }

    #[test]
    fn custom_hey_spec_keyword_initializes_against_the_pinned_model() {
        let Ok(directory) = std::env::var("SPECORS_KWS_MODEL_DIR") else {
            return;
        };
        let directory = std::path::PathBuf::from(directory);
        let mut config = KeywordSpotterConfig::default();
        config.model_config.transducer.encoder = Some(
            directory
                .join("encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx")
                .to_string_lossy()
                .into_owned(),
        );
        config.model_config.transducer.decoder = Some(
            directory
                .join("decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx")
                .to_string_lossy()
                .into_owned(),
        );
        config.model_config.transducer.joiner = Some(
            directory
                .join("joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx")
                .to_string_lossy()
                .into_owned(),
        );
        config.model_config.tokens =
            Some(directory.join("tokens.txt").to_string_lossy().into_owned());
        config.model_config.modeling_unit = Some("bpe".to_string());
        config.model_config.bpe_vocab =
            Some(directory.join("bpe.model").to_string_lossy().into_owned());
        config.model_config.provider = Some("cpu".to_string());
        config.model_config.num_threads = 1;
        config.keywords_buf = Some(
            build_keyword_buffer(&directory.join("bpe.model"))
                .expect("HEY SPEC should tokenize with the installed model"),
        );
        config.keywords_score = 2.0;
        config.keywords_threshold = 0.25;

        let spotter = KeywordSpotter::create(&config)
            .expect("sherpa-onnx should accept the model-derived HEY SPEC keyword");
        let _stream = spotter.create_stream();
    }

    #[test]
    fn english_kws_runtime_smoke_test_when_model_fixture_is_available() {
        let Ok(directory) = std::env::var("SPECORS_KWS_MODEL_DIR") else {
            return;
        };
        let directory = std::path::PathBuf::from(directory);
        let mut config = KeywordSpotterConfig::default();
        config.model_config.transducer.encoder = Some(
            directory
                .join("encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx")
                .to_string_lossy()
                .into_owned(),
        );
        config.model_config.transducer.decoder = Some(
            directory
                .join("decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx")
                .to_string_lossy()
                .into_owned(),
        );
        config.model_config.transducer.joiner = Some(
            directory
                .join("joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx")
                .to_string_lossy()
                .into_owned(),
        );
        config.model_config.tokens =
            Some(directory.join("tokens.txt").to_string_lossy().into_owned());
        config.model_config.modeling_unit = Some("bpe".to_string());
        config.model_config.bpe_vocab =
            Some(directory.join("bpe.model").to_string_lossy().into_owned());
        config.model_config.provider = Some("cpu".to_string());
        config.model_config.num_threads = 1;
        config.keywords_file = Some(
            directory
                .join("keywords.txt")
                .to_string_lossy()
                .into_owned(),
        );
        let spotter = KeywordSpotter::create(&config).expect("English KWS model should initialize");
        let wave = Wave::read(directory.join("test_wavs/0.wav").to_string_lossy().as_ref())
            .expect("upstream English KWS sample must load");
        let stream = spotter.create_stream();
        stream.accept_waveform(wave.sample_rate(), wave.samples());
        stream.accept_waveform(
            wave.sample_rate(),
            &vec![0.0; (wave.sample_rate() / 2) as usize],
        );
        stream.input_finished();
        let mut detected = false;
        while spotter.is_ready(&stream) {
            spotter.decode(&stream);
            if spotter
                .get_result(&stream)
                .is_some_and(|result| !result.keyword.is_empty())
            {
                detected = true;
                break;
            }
        }
        assert!(
            detected,
            "upstream English keyword sample should be detected"
        );
    }
}
