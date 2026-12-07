# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- Restrict SSH transport algorithms and match fingerprint approvals to the profile and endpoint.
- Narrow desktop IPC permissions and limit navigation to the local workspace.
- Minimize sensitive content in automatic database history.
- Preserve encrypted credentials when the Windows vault key is missing and validate the backup envelope version before restoring.

### Fixed

- Stop accidental text highlighting in the terminal's Remote files list.

## [1.3.0] - 2026-12-07

### Added

- Remote Desktop tabs with fullscreen, display scaling, clipboard redirection and Ctrl+Alt+Del.
- Unified Hosts, OpenSSH import, terminal tab pinning, and environment and tag filters.
- SSH broadcast, timestamped logs, scrollback export, agent forwarding, and saved port forwards.
- Remote ZIP and TAR.GZ operations, network throughput, and a sortable process list.
- Database autocomplete, formatting, query history, EXPLAIN, and CSV/JSON results export.

### Changed

- Include saved layouts, folder pairs and queries in configuration backups. Added interface density, accent colors and an on-demand update check.

## [1.1.0] - 2026-11-26

### Added

- Copy files and folders between two connected SSH hosts. The queue shows both endpoints and the app streams the data locally.

## [1.0.0-rc.12] - 2026-11-26

### Fixed

- Aligned host cards, search and recent transfers across window sizes.
- Show SSH host and latency only for an active connection.

## [1.0.0-rc.11] - 2026-11-26

### Added

- Record serial output with UTC timestamps and set separate upload and download limits for SFTP.

## [1.0.0-rc.10] - 2026-11-26

### Added

- Six workspace themes and fullscreen for SSH, SFTP, Serial and databases.
- Show newly connected COM ports and adapter details from Windows.

## [1.0.0-rc.9] - 2026-11-26

### Added

- Five terminal palettes, offline fonts and configurable terminal text color.
- Drop files or folders onto the remote SFTP path field.

## [1.0.0-rc.8] - 2026-11-25

### Changed

- Renamed the app to VEXSSH and preserved profiles and credentials across Windows upgrades from RC7.

### Fixed

- Reveal the window after the workspace is ready to eliminate the startup flash.

## [1.0.0-rc.7] - 2026-11-25

### Fixed

- Restored terminal colors, monospace alignment and fullscreen terminal rendering.

[Unreleased]: https://github.com/FishyBite/VEXSSH/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.0
[1.1.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.1.0
[1.0.0-rc.12]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.12
[1.0.0-rc.11]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.11
[1.0.0-rc.10]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.10
[1.0.0-rc.9]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.9
[1.0.0-rc.8]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.8
[1.0.0-rc.7]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.7
