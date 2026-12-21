# FRL Recorder

Receives the F1 25 game's UDP telemetry (formats 2025 and 2026) and sends every finished
qualifying and race to FRL Race Control (`/api/recorder/upload`). The packets are forwarded raw;
the app reads them (`lib/recorder/`), so new game formats need no new recorder.

- Window: http://127.0.0.1:20780 (opens in the browser)
- Flags: `--port 20777`, `--ui 127.0.0.1:20780`, `--no-browser`, `--key frlr_…`, `--app <url>`, `--data <dir>`
- Settings and recordings: the user config folder (`frl-recorder/`)

Build: `go build .` · Test: `go test ./...` · Release: push a tag `recorder-v<version>`
(GitHub Actions builds Windows, macOS, Linux and Raspberry Pi and publishes the release).
Keep `LATEST_RECORDER_VERSION` in `lib/recorder/release.ts` in step with the tag.
