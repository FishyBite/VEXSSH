# VEXSSH release audit

Reviewed 2026-12-07 against `24e74f8` and the existing local 1.3.1 Remote files patch. GitHub's published baseline is 1.3.0. Earlier release notes describe 1.1.0. Line numbers refer to the pre-remediation tree. This report is a source review plus targeted checks, not a certification.

## Findings and proposed work

| Severity | Finding | Evidence and proposed fix |
| --- | --- | --- |
| High | SSH negotiation inherits legacy library defaults. | `src-tauri/src/ssh.rs:236–243` sets host-key preferences only and accepts a profile override. The locked libssh2 supports SHA-1, DSA, and CBC methods. Set explicit host key, KEX, cipher, and MAC policies for each session and validate overrides. Keep RSA SHA-2 available. |
| High | Creating a new vault key is protected only within one process. A missing Windows credential can also lead to a new key being generated despite existing ciphertext. | `src-tauri/src/security.rs:21–37,58–79`. Serialize first-time initialization across processes and make missing-key recovery explicit. Preserve existing records and Windows credential names. |
| Medium | Application commands rely on a broad local renderer dispatch boundary. | `src-tauri/capabilities/default.json:6–15`, `src-tauri/tauri.conf.json:15–17`, `src-tauri/src/lib.rs:41–127`, `src-tauri/src/window_style.rs:213–224`. Scope the dispatcher to the main local renderer, block navigation away from the bundled document and deny popups, replace default plugin permissions with the frontend's actual calls, and add restrictive CSP directives. Tauri already denies remote IPC by default in the absence of remote capabilities. External IPC compromise is UNVERIFIED. |
| Medium | Fingerprint approval in the backend can omit hostname or port, even though the UI provides both. | `src-tauri/src/ssh.rs:244–274`, `src/App.tsx:1758–1805`. Bind production approvals to the profile and endpoint and preserve backend blocking on mismatches. |
| Medium | Automatic database history can persist SQL literals and raw driver errors in plain configuration. | `src/databaseQueries.ts:43–52`, `src/DatabaseQueryEditor.tsx:96–114`. Prefer a safe statement summary and fixed failure message for automatic history. Explicitly saved queries remain user-authored text. |
| Medium | The encrypted configuration reader accepts an unrecognized outer version. | `src-tauri/src/security.rs:281–331`. Validate the envelope version before deriving a key. Exercise historical v1, wrong password, and edited ciphertext. |
| Medium | Password submissions construct a shared object containing both password and passphrase. | `src-tauri/src/ssh.rs:275–285,362–371`. Construct credentials for the chosen authentication method only and retain support for reading existing records. |
| Medium | Remote transfer replacement and symlink checks are limited by separately performed SFTP operations. | `src-tauri/src/transfers/conflict.rs:24–58,274–303`, `src-tauri/src/transfers/resume.rs:247–356`, `src-tauri/src/files.rs:73–112,267–330`. Type, size, and second-resolution mtime are not a content revision. Preserve conflict confirmations and use stronger identity where feasible. Document the remaining race and avoid presenting client checks as a filesystem sandbox. |
| Low | Native key buffers lack consistent zeroization, and optional recordings may include echoed secrets. | `src-tauri/src/security.rs:21–79`, `src-tauri/src/terminal_tools.rs`, `src-tauri/src/serial/recording.rs`. Zeroize owned key and plaintext serialization buffers where practical. Document plaintext recordings and user-authored snippets. Full memory erasure is UNVERIFIED. |
| Low | Failure mid-backup or a disconnected SFTP session can leave staging files. | `src-tauri/src/files.rs:275–329,341–377`. Write complete backup content before publishing its final name. Keep complete backups. Remote cleanup remains best-effort on connection loss. |
| Low | There is no regular build/lint CI, release build workflow, community guidance, or consolidated third-party inventory. | `.github/workflows/{download-index,secret-scan}.yml`, `public/licenses/`, `tools/dbbridge/THIRD-PARTY-NOTICES.txt`. Keep the existing workflows and notices. Add pinned CI, checksums, release workflow, policy files, and reproducible dependency and license inventory. |

No Critical issue was confirmed by this audit. Keep this review branch unpublished until verified fixes and private reporting are ready.

## Credentials, storage, and privacy

- `src-tauri/src/storage.rs:61–108` and `src-tauri/src/profile_paths.rs:5–20` select SQLite in `%APPDATA%\com.nexssh.desktop\nexssh.sqlite3` or an existing renamed profile under `com.vexssh.desktop\vexssh.sqlite3`. SQLite uses WAL. Configuration and host fingerprints are separate from the encrypted `secrets` rows.
- `src-tauri/src/security.rs:21–79` uses AES-256-GCM with a fresh 96-bit random nonce per record. The OS credential store holds a random 256-bit key under the profile's established service name. There is no application master password, password-change UI, or idle auto-lock. The configuration export password is separate. Its encrypted v1 envelope uses Argon2id v0x13 (19,456 KiB, two iterations, parallelism one) with a random 16-byte salt and AES-256-GCM. Passwordless export is JSON. Vault entries and host pins do not travel in a configuration export.
- Password and passphrase input can exist in renderer and Rust memory during authentication. A loaded private key is encrypted in SQLite, or remains a separate OpenSSH file referenced by path. Session reuse can retain credentials in memory. Full crash-dump contents and system-level credential protections are UNVERIFIED. Display diagnostics restrict recorded locations/categories rather than persisting raw exception text (`src/diagnostics.ts:16–56`, `src-tauri/src/diagnostics.rs:67–134`).
- Database secrets reuse the vault with profile, endpoint and verified SSH binding (`src-tauri/src/database_credentials.rs:7–49`). The Go driver bridge receives connection details over stdin and returns results over stdout (`src-tauri/src/database.rs:131–192`). Explicitly saved queries, snippets, command history, and opt-in session logs can contain sensitive data as ordinary text.

## SSH trust and authentication

`src-tauri/src/ssh.rs:236–371` computes a SHA-256 fingerprint and checks the saved pin before sending credentials. First connection prompts for trust. Changed keys are blocked pending explicit review of the old and new fingerprints (`src/App.tsx:1758–1805`). Pins are indexed by profile and checked against hostname and port (`src-tauri/src/security.rs:85–109`). Password, Ed25519/RSA key file or vault key, and agent paths exist. Agent signing policy beyond the negotiated algorithms is UNVERIFIED.

## Desktop and IPC

The only application command is `request` (`src-tauri/src/lib.rs:116–127`). Its dispatch is internal and includes:

| Operations | Validation in handlers and boundary |
| --- | --- |
| Configuration, vault, host pins, package updates | SQLite state/transaction checks in `storage.rs`; encrypted export and import constraints in `security.rs`; signed package, directory and executable validation in `updates.rs`. Filesystems run with the current user's rights. |
| SSH connections and attempts, PTY, agent, tunnels, monitor | Saved profile, port and session lookups in `ssh.rs` and `ssh_attempt.rs`; bound-session checks for port forwarding and monitor in `tunnels.rs` and `monitor.rs`. Shell typing, startup commands and snippets intentionally send operator-authored commands. SIGTERM validates PID/start identity and requires a confirmation in the UI. |
| Files, checksum, tail, archive, transfers | Session IDs, path/name helpers and limits in `files.rs`, `file_checksum.rs`, `log_tail.rs`, `remote_archive.rs` and `transfers.rs`. Archive arguments are encoded and archive members are checked server-side. Manual local file actions can access current-user paths. |
| Database, serial, RDP | Driver/profile/read-only checks in `database.rs` and Go bridge, port and serial settings in `serial.rs`, saved RDP settings and native control gates in `rdp.rs` and `rdp_worker.cpp`. Exact production policy for arbitrary queries must be evaluated with the database account's actual grants. |
| Window, clipboard, diagnostics, web links, SSH config import | Window actions are main-window scoped. Clipboard reads/writes validate data before native use. Diagnostics are local. Link opener checks HTTP(S). Config import uses a named default location or native chooser and validates size/UTF-8 (`terminal_tools.rs:83–127`, `ssh_config_import.rs`). |

No React raw-HTML rendering of file names, remote banners, or terminal output was found. Terminal bytes are rendered by xterm and file names are React text. Fonts, scripts and styles are bundled. An explicit update check fetches public GitHub release data (`src/releaseCheck.ts:22–27`). The installer uses Microsoft's separately signed WebView2 bootstrapper when the runtime is missing (`tools/windows/setup.iss`). Platform-level WebView2, Windows and driver activity is outside this source audit.

## File transfers and remote editing

`src-tauri/src/transfers/conflict.rs:146–304` implements Skip, Keep Both, and Replace with stale decision checks. `transfers.rs:200–329,541–560,640–742` validates entry names, rejects symlink/special leaves, and uses no-replace publication for new local downloads on Windows. Host-to-host SFTP streams locally between two verified sessions. SFTP has cooperative cancellation and resumable partials bound to the verified endpoints. SCP starts over after interruption. No pause operation was found (`transfers.rs:921–938,1118–1179`, `src/Transfers.tsx:96–106`). Editor bytes remain in memory and remote staging for the SSH edit flow. Revision checks and OpenSSH atomic rename protect against many accidental overwrites (`src-tauri/src/files.rs:267–377`). Full no-follow and atomic revision guarantees on an actively modified remote directory are UNVERIFIED.

## Serial and databases

Serial workers report disconnection, release the handle and finish recordings on non-transient I/O errors (`src-tauri/src/serial.rs:147–169,233–246`). Physical adapter removal is UNVERIFIED. The driver bridge has SQLite, MySQL/MariaDB, PostgreSQL, SQL Server, Oracle, MongoDB and Redis. Network presets use verified TLS by default, retain the logical hostname across a verified SSH tunnel, and can use OS-vault credentials (`src-tauri/src/database.rs:204–289`, `tools/dbbridge/sql.go:93–187`, `tools/dbbridge/nosql.go:47–81,254–275`). Prior integration runs verified SQLite, MariaDB, PostgreSQL, MongoDB and a Redis-compatible server. Live Oracle and SQL Server logins are UNVERIFIED.

## Legacy naming inventory

Case-insensitive old-name matches in tracked text at audit time. The installer AppID, executable location, Windows AppUserModelID, credential service, updater formats, and storage/browser import keys are compatibility identifiers. Historical release asset URLs preserve downloads. User-facing branding is VEXSSH. Replacing Windows identifiers in place would require an explicit profile, credential and pinned-shortcut migration.

| File | Lines |
| --- | --- |
| `DOWNLOADS.md` | 58, 67, 70 |
| `README.md` | 92 |
| `src-tauri/src/profile_paths.rs` | 6, 9, 12, 14, 20, 30, 32, 37, 38, 40, 41 |
| `src-tauri/src/security.rs` | 24, 310, 328, 347 |
| `src-tauri/src/storage.rs` | 91 |
| `src-tauri/src/transfers.rs` | 163 |
| `src-tauri/src/updates.rs` | 24, 232, 315, 454, 458, 504, 543, 949, 1007, 1181, 1182, 1189, 1295, 1296, 1452 |
| `src-tauri/src/window_style.rs` | 216 |
| `src-tauri/tauri.conf.json` | 5 |
| `src/configLibraries.test.ts` | 24, 26, 27, 34, 37, 39, 40, 43, 57, 58, 61, 109 |
| `src/configLibraries.ts` | 10 |
| `src/legacyPreferences.ts` | 6, 7 |
| `src/migrateLibraries.ts` | 37 |
| `tests/desktop-palette.mjs` | 164 |
| `tests/run_relay_integration.py` | 98 |
| `tests/test_download_index.py` | 35, 51 |
| `tests/test_release_navigation.py` | 14 |
| `tools/build_download_index.py` | 45 |
| `tools/windows/setup.iss` | 36, 40, 49, 62, 66, 67, 84, 95, 96 |

## Repository and baseline checks

- The working version was consistent at 1.3.1 in npm, Cargo and Tauri. Inno reads ProductVersion from the app binary. Repository includes icons and screenshot assets. No tracked current-tree release executables, private-key files or SQLite databases were found.
- The MIT project license and the JetBrains Mono and IBM Plex Mono OFL notices already exist in `public/licenses`. Inter is also bundled, and its notice needs inclusion. The Go drivers have a separate notice. No About page was found in Settings.
- `gitleaks git --redact=100 --log-opts='--all'` scanned 56 commits and surfaced six private-key pattern matches at `security.rs:392,447,465` in `a0c2f823` and `a2711375`. Reviewed as key-format detection or malformed test input. No live key material was confirmed. An absence of matches is not proof that history contains no secrets.
- `npm audit --json` returned zero advisories for the baseline lockfile on this run. `cargo audit --version` reported the tool missing initially. Results of a later RustSec check must be distinguished from this baseline.
- Baseline `cargo fmt -- --check` failed with 154 formatting locations. Existing test files include browser fixtures, native Windows and localhost integrations, and Rust, TypeScript, Go and Python unit tests. `SECURITY.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, issue templates, Dependabot, regular build CI, and an automatic executable release workflow were absent.

### RustSec follow-up

`cargo audit --file src-tauri/Cargo.lock --json` found seven package advisories in the baseline lockfile. Applicability to Windows VEXSSH was assessed separately from package presence. No attempt was made to reproduce a vulnerability.

| Severity for triage | Advisory | Proposed remediation |
| --- | --- | --- |
| High | `RUSTSEC-2026-0459`, bundled SQLite | Upgrade `rusqlite` to a line with patched `libsqlite3-sys` and verify reopening older database files. |
| Medium | `RUSTSEC-2026-0649` and `RUSTSEC-2026-0592`, JSON and URL parsing | Apply compatible patches and re-run the desktop boundary and profile tests. |
| Medium | `RUSTSEC-2026-0594`, cookie crypto | Check whether a compatible patch is available. The advisory involves process forking, which is UNVERIFIED for this Windows application path. |
| Medium | `RUSTSEC-2026-0387`, `RUSTSEC-2026-0620`, and `RUSTSEC-2023-0071`, crypto dependencies | Evaluate compatible upgrades without changing identity formats. Runtime reachability of the affected arithmetic/operations is UNVERIFIED. |

Additional warnings cover unmaintained `chrono` and `proc-macro-error`, an unsoundness advisory for `glib` in the cross-platform lockfile, and a yanked `pin-project-lite` patch. The strict Clippy baseline reports four lints across `updates.rs` and `ssh_config_import.rs`. TypeScript, production Vite and the 144 frontend tests passed.
