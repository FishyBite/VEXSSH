# Windows release review

This review covers the Windows hardening and Remote files changes developed after 1.3.0. The initial findings are in [AUDIT.md](AUDIT.md). Published installers and portable builds are listed on [GitHub Releases](https://github.com/FishyBite/VEXSSH/releases).

## Changes by phase

| Phase | Result |
| --- | --- |
| 0. Audit | Mapped credential storage, fingerprint trust, WebView IPC, transfers, database and serial paths, product identifiers, and repo hygiene. Reviewed six historical secret scanner matches as parser and malformed-test strings. |
| 1. Security | Restricted SSH transport, scoped trust approval, narrowed WebView permissions and navigation, protected first vault initialization, validated encrypted backup versions, minimized automatic query history, and patched JSON, URL, cookie and SQLite dependencies. Existing vault names and ciphertext formats are readable without migration. |
| 2. Release hygiene | Added release notes from GitHub history and reproducible third-party inventories and notice files. Windows setup, downloads and metadata use VEXSSH with existing compatibility identifiers for the installed app, credential vault, profiles and historical assets. |
| 3. Documentation | Updated the README and demo screenshots, added reporting policy, contribution instructions and issue forms. The public README and seven screenshots were verified on GitHub. |
| 4. CI and packaging | Added lint/typecheck/build and tests for Windows, advisory reporting, tag-driven packaging and checksum verification, and Dependabot. Checked workflows with actionlint and exercised local installer creation/extraction and checksum verification. |
| 5. Quality | Applied Rust formatting and fixed strict Clippy diagnostics. Added regressions for host-pin persistence, profile parsing, and SFTP names. Remote folder errors now explain the failed action, and unrepresentable names no longer prevent listing valid entries. |

## Commands and results

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm audit --json
cargo +1.99.1 fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo +1.99.1 clippy --manifest-path src-tauri/Cargo.toml --locked --offline --all-targets -- -D warnings
cargo +1.99.1 test --manifest-path src-tauri/Cargo.toml --locked --offline
cargo +1.99.1 build --manifest-path src-tauri/Cargo.toml --locked --offline --features tauri/custom-protocol
cargo audit --file src-tauri/Cargo.lock --json
go -C tools/dbbridge test -mod=readonly ./...
go -C tools/dbbridge vet ./...
python -B -m unittest discover -s tests -p 'test_*.py'
actionlint
gitleaks git --redact=100 --log-opts=24e74f8..HEAD .
```

On the local Windows build, npm lint, TypeScript, the Vite production build, and 147 frontend tests passed. Rust formatting, strict Clippy and 90 Rust tests passed. The default Rust run skipped 12 fixture-dependent tests. The isolated live SSH suite verified password, Ed25519 and RSA authentication, ProxyJump, changed fingerprint rejection, port forwards and encrypted backup. The Windows RDP control negotiated and resized in a loopback fixture. Go tests and vet passed. Python ran 12 tests including two POSIX-only Windows skips. All six POSIX archive tests passed with the POSIX runtime.

The local Edge runner completed all 39 browser scenarios, including 62 cases in `node tests/files-drag-drop.mjs`. The final embedded Windows executable repeated `python tests/run_relay_integration.py <exe>` with two disposable SSH hosts. Both directory trees matched including binary files and empty directories, and the copy resumed after interruption. The release packaging scripts built and extracted a local Inno Setup package using a previously built 1.3.1 PE, and rejected a mismatching tag and a modified license asset in validation mode.

Phase 0 identified 154 Rust formatting locations and four strict Clippy diagnostics before remediation. The format and lint checks passed after Phase 5. The npm advisory scan reported no entries. The 1.3.1 Rust lockfile reported three vulnerabilities. After 1.3.1, the upgrade to ssh-key 0.7 and ed25519-dalek 3 selected patched versions of crypto-bigint, curve25519-dalek and rsa. A fresh Cargo audit reported zero vulnerabilities. CI continues to publish the audit results, including informational warnings.

## Open items

- libssh2 can fall back to an older RSA user-authentication signature with older servers or agents.
- Physical serial unplug, live Oracle and SQL Server, and clipboard and Ctrl+Alt+Del after a real RDP login are UNVERIFIED. Existing database histories can contain sensitive text from earlier versions. Protect backups and explicitly saved queries accordingly.
- SFTP server behavior limits atomic identity checks in directories other processes can mutate. Incomplete remote file staging may require manual cleanup after losing a connection.
- GitHub private vulnerability reporting is enabled. Version tag creation triggers publication. The v1.3.1 tag has a repository ruleset restricting its creation, updates and deletion. Review tag protection when preparing the next release.
- Stable releases from 1.3.3 sign the in-app update ZIP using a dedicated Ed25519 key supplied to the signing step through GitHub Actions. VEXSSH checks the signature before scheduling installation. The Windows installer and portable executable are distributed without Authenticode signatures. See the [Windows build and signing instructions](tools/windows/README.md).
