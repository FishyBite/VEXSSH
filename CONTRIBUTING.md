# Contributing to VEXSSH

Follow the Windows setup in the [README](README.md#build-from-source). Explain what you are changing and why in your pull request. Keep commits focused and use messages such as `fix: preserve SFTP folder selection`.

```powershell
npm ci
npm run lint
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked
go -C tools/dbbridge test ./...
python -B -m unittest discover -s tests -p 'test_*.py'
```

Use disposable local fixtures and remove sensitive material from screenshots and logs. Read the [security policy](SECURITY.md) before reporting a vulnerability.
