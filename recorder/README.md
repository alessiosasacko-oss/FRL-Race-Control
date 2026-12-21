# FRL Recorder

Receives the F1 25 game's UDP telemetry (formats 2025 and 2026) and sends every finished
qualifying and race to FRL Race Control (`/api/recorder/upload`). The packets are forwarded raw;
the app reads them (`lib/recorder/`), so new game formats need no new recorder.

- Windows / macOS: app with its own window (`-tags gui`, webview), Windows installer
  (`packaging/windows.iss`, Inno Setup) and Mac DMG (universal app), built in CI
- Linux / Raspberry Pi: command line, window in the browser at http://127.0.0.1:20780
- Flags: `--port 20777`, `--ui 127.0.0.1:20780`, `--no-browser`, `--key frlr_…`, `--app <url>`, `--data <dir>`
- Settings and recordings: the user config folder (`frl-recorder/`)

Build: `go build .` · Test: `go test ./...`
Release: raise `LATEST_RECORDER_VERSION` in `lib/recorder/release.ts` and merge into main –
GitHub Actions builds Windows, macOS, Linux and Raspberry Pi and publishes `recorder-v<version>`.
