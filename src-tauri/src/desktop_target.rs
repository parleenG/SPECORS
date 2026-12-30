use serde::{Deserialize, Serialize};
use wininfo::Wininfo;

/// Identity of the external window that was active when SPECORS was activated.
///
/// This is a snapshot, not proof that an editable composer is focused. The
/// insertion layer must revalidate it immediately before sending any text.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TargetSnapshot {
    pub window_id: Option<String>,
    pub title: String,
    pub app_id: String,
    pub app_name: Option<String>,
    pub process_id: Option<u32>,
}

impl TargetSnapshot {
    /// Fail closed when the OS cannot provide enough identity to distinguish
    /// the intended target from another application or window.
    pub fn matches(&self, current: &Self) -> bool {
        if self.app_id.is_empty()
            || self.app_id != current.app_id
            || self.process_id.is_none()
            || self.process_id != current.process_id
        {
            return false;
        }

        match (&self.window_id, &current.window_id) {
            (Some(expected), Some(actual)) => expected == actual,
            // If the OS cannot provide a stable window handle, require a
            // non-empty exact title match in addition to app + process identity.
            // Missing title data is not evidence that the original target is safe.
            _ => {
                !self.title.trim().is_empty()
                    && !current.title.trim().is_empty()
                    && self.title == current.title
            }
        }
    }
}

/// Capture the foreground application before SPECORS displays its own window.
pub fn capture_active_target() -> Option<TargetSnapshot> {
    let mut windows = Wininfo::new();
    let window = windows.active()?;

    let snapshot = TargetSnapshot {
        window_id: window.id,
        title: window.title,
        app_id: window.app_id,
        app_name: window.app_name,
        process_id: window.pid,
    };

    // Never treat SPECORS itself as an external insertion target.
    if snapshot.process_id == Some(std::process::id())
        || snapshot.app_id.trim().is_empty()
        || snapshot.process_id.is_none()
    {
        return None;
    }

    Some(snapshot)
}

#[tauri::command]
pub fn verify_active_target_snapshot(snapshot: TargetSnapshot) -> bool {
    capture_active_target().is_some_and(|current| snapshot.matches(&current))
}

#[cfg(test)]
mod tests {
    use super::TargetSnapshot;

    fn snapshot(
        window_id: Option<&str>,
        app_id: &str,
        title: &str,
        process_id: Option<u32>,
    ) -> TargetSnapshot {
        TargetSnapshot {
            window_id: window_id.map(str::to_owned),
            title: title.to_owned(),
            app_id: app_id.to_owned(),
            app_name: Some(app_id.to_owned()),
            process_id,
        }
    }

    #[test]
    fn same_window_identity_matches() {
        let expected = snapshot(Some("window-1"), "cursor", "project", Some(10));
        let current = snapshot(Some("window-1"), "cursor", "renamed tab", Some(10));
        assert!(expected.matches(&current));
    }

    #[test]
    fn different_window_identity_does_not_match() {
        let expected = snapshot(Some("window-1"), "cursor", "project", Some(10));
        let current = snapshot(Some("window-2"), "cursor", "project", Some(10));
        assert!(!expected.matches(&current));
    }

    #[test]
    fn same_window_id_with_different_process_is_rejected() {
        let expected = snapshot(Some("window-1"), "cursor", "project", Some(10));
        let current = snapshot(Some("window-1"), "cursor", "project", Some(11));
        assert!(!expected.matches(&current));
    }

    #[test]
    fn fallback_requires_process_and_app_identity() {
        let expected = snapshot(None, "cursor", "project", Some(10));
        let same = snapshot(None, "cursor", "project", Some(10));
        let different_process = snapshot(None, "cursor", "project", Some(11));
        let different_app = snapshot(None, "vscode", "project", Some(10));

        assert!(expected.matches(&same));
        assert!(!expected.matches(&different_process));
        assert!(!expected.matches(&different_app));
    }

    #[test]
    fn missing_window_identity_requires_non_empty_exact_title() {
        let expected = snapshot(None, "cursor", "project", Some(10));
        let missing_title = snapshot(None, "cursor", "", Some(10));
        let different_title = snapshot(None, "cursor", "another window", Some(10));

        assert!(!expected.matches(&missing_title));
        assert!(!missing_title.matches(&expected));
        assert!(!expected.matches(&different_title));
    }

    #[test]
    fn missing_process_identity_never_matches() {
        let expected = snapshot(None, "cursor", "project", None);
        let current = snapshot(None, "cursor", "project", None);
        assert!(!expected.matches(&current));
    }

    #[test]
    fn empty_app_identity_never_matches() {
        let expected = snapshot(None, "", "project", Some(10));
        let current = snapshot(None, "", "project", Some(10));
        assert!(!expected.matches(&current));
    }
}
