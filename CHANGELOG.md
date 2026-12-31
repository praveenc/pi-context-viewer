# Changelog

This file lists the changes that a user of pcv can see. The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0.0, a minor version can break things.

## [Unreleased]

### Added

- The `pcv` command starts a local, read-only web app on `127.0.0.1`, port 4681. Options: `--port`, `--pi-home`, `--session` and `--open`.
- A session browser that lists your pi sessions with title, model, folder, state, context and cost. The page opens a session, but it has no detailed views yet.
- A live data stream that keeps the page current while a session file grows.
- Redaction of secrets in the text that the page shows.
- A manifest for extension data, such as window sizes and messages where only the last copy counts.

### Security

- The server listens on `127.0.0.1` only and rejects requests with an unknown host name.
- The app reads only `.jsonl` files in the pi sessions folder, and never writes there.

[Unreleased]: https://github.com/praveenc/pi-context-viewer/commits/main
