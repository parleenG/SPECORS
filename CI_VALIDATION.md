# Desktop Build Validation

## Automated checks

The repository's Desktop foundation CI workflow runs on Windows, macOS, and Ubuntu.

For each operating system it:
1. installs the platform prerequisites;
2. installs the Node dependencies;
3. runs strict TypeScript project checks with `npm run check`;
4. builds the Tauri desktop bundle with `npm run tauri -- build`.

The native bundle includes the SPECORS application icon from `src-tauri/icons/icon.png`.

## Manual checks still required

Automated compilation cannot prove window focus, global shortcut behavior, accessibility permissions, or insertion into a specific third-party composer. Those checks require running the app on the target operating systems and testing each supported application adapter.

## Result tracking

The CI workflow is the source of truth for automated build status. Do not describe a platform as validated until its corresponding job completes successfully.
