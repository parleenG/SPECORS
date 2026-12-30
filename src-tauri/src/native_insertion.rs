use crate::desktop_target::{verify_active_target_snapshot, TargetSnapshot};
use enigo::{Enigo, Keyboard, Settings};

const MAX_INSERTION_BYTES: usize = 100_000;

/// Validate the user-approved insertion request before any OS input is emitted.
fn validate_request(
    snapshot: &TargetSnapshot,
    text: &str,
    approved: bool,
) -> Result<(), &'static str> {
    if !approved {
        return Err("Insertion requires explicit user approval.");
    }
    if text.trim().is_empty() {
        return Err("There is no prepared prompt to insert.");
    }
    if text.len() > MAX_INSERTION_BYTES {
        return Err("The prepared prompt exceeds the insertion size limit.");
    }
    if snapshot.app_id.trim().is_empty() || snapshot.process_id.is_none() {
        return Err("The original target identity is incomplete.");
    }
    Ok(())
}

/// Insert text into the currently focused window only if it is still the
/// exact external window captured when the user activated SPECORS.
/// This function never emits Enter or a submit shortcut.
#[tauri::command]
pub fn insert_approved_text(
    snapshot: TargetSnapshot,
    text: String,
    approved: bool,
) -> Result<(), String> {
    validate_request(&snapshot, &text, approved).map_err(str::to_owned)?;

    if !verify_active_target_snapshot(snapshot.clone()) {
        return Err("The active application or window changed. Nothing was typed. Return to the intended prompt box and activate SPECORS again.".into());
    }

    let mut enigo = Enigo::new(&Settings::default())
        .map_err(|error| format!("Native text input is unavailable: {error}"))?;

    // Enigo initialization may take time or interact with OS input services.
    // Revalidate after initialization, as close as possible to the first keystroke.
    if !verify_active_target_snapshot(snapshot) {
        return Err("The active application or window changed before typing. Nothing was inserted. Return to the intended prompt box and activate SPECORS again.".into());
    }

    enigo.text(&text).map_err(|error| {
        format!("Text insertion failed. The prompt remains available in SPECORS: {error}")
    })?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{validate_request, MAX_INSERTION_BYTES};
    use crate::desktop_target::TargetSnapshot;

    fn target() -> TargetSnapshot {
        TargetSnapshot {
            window_id: Some("window-1".into()),
            title: "Prompt composer".into(),
            app_id: "cursor".into(),
            app_name: Some("Cursor".into()),
            process_id: Some(42),
        }
    }

    #[test]
    fn insertion_requires_explicit_approval() {
        assert_eq!(
            validate_request(&target(), "Build a dashboard", false),
            Err("Insertion requires explicit user approval.")
        );
    }

    #[test]
    fn insertion_rejects_empty_prompt() {
        assert_eq!(
            validate_request(&target(), "  ", true),
            Err("There is no prepared prompt to insert.")
        );
    }

    #[test]
    fn insertion_rejects_oversized_prompt() {
        let oversized = "x".repeat(MAX_INSERTION_BYTES + 1);
        assert_eq!(
            validate_request(&target(), &oversized, true),
            Err("The prepared prompt exceeds the insertion size limit.")
        );
    }

    #[test]
    fn insertion_accepts_approved_bounded_prompt_with_target_identity() {
        assert_eq!(
            validate_request(&target(), "Build a dashboard", true),
            Ok(())
        );
    }

    #[test]
    fn insertion_rejects_incomplete_target_identity() {
        let mut incomplete = target();
        incomplete.process_id = None;
        assert_eq!(
            validate_request(&incomplete, "Build a dashboard", true),
            Err("The original target identity is incomplete.")
        );
    }
}
