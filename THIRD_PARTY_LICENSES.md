# VEXSSH third-party licenses

The [MIT license](LICENSE) covers VEXSSH project code. Third-party components retain their own licenses.

## Bundled fonts

- [Inter](public/licenses/Inter.txt), SIL Open Font License 1.1
- [IBM Plex Mono](public/licenses/IBM-Plex-Mono.txt), SIL Open Font License 1.1
- [JetBrains Mono](public/licenses/JetBrains-Mono.txt), SIL Open Font License 1.1

## Database bridge

The Go database bridge ships with its [copyright and license notices](tools/dbbridge/THIRD-PARTY-NOTICES.txt).

## Vendored native code

The notice bundle includes the OpenSSL, libssh2 and zlib source notices. The [SQLite core is public domain](https://www.sqlite.org/copyright.html). WebView2 is a separately distributed Microsoft runtime and is covered by its own terms.

## Dependency inventories

The Rust inventory follows normal Cargo dependencies on x64 Windows. The npm inventory uses installed production dependencies from the package lock and can include packages that Vite does not bundle. Dual-license expressions reproduce each dependency's declared terms. The [notice bundle](THIRD_PARTY_NOTICES.txt) carries the corresponding license texts and copyright notices. For MPL-covered dependencies, the inventory links to the published source packages.

Run `npm ci` from the repository root. Use an x64 Windows Rust toolchain and Python 3.10 or later to regenerate the inventories. The generator reads the local package archives and supplemental notice files.

```powershell
$licenseMetadata=Join-Path $env:TEMP 'vexssh-license-metadata.json'
cargo fetch --locked --target x86_64-pc-windows-msvc --manifest-path src-tauri/Cargo.toml
cargo metadata --locked --offline --format-version 1 --filter-platform x86_64-pc-windows-msvc --manifest-path src-tauri/Cargo.toml | Set-Content -Encoding utf8 $licenseMetadata
python tools/build_license_inventory.py --repo . --cargo-metadata $licenseMetadata --lock package-lock.json --supplemental tools/license-notices/sources.json --output THIRD_PARTY_LICENSES.md --notices THIRD_PARTY_NOTICES.txt --fail-missing
```

### Rust

| Package | Version | Declared license | License and notices |
|---|---|---|---|
| [adler2](https://crates.io/crates/adler2/2.0.1) | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | `a21c914647d33e48`, `1bc86297d0320153`, `30fefc3a7d6a0041` |
| [aead](https://crates.io/crates/aead/0.5.2) | 0.5.2 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `b38f573d5bc805e3` |
| [aead](https://crates.io/crates/aead/0.6.1) | 0.6.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `1aed52f3af3d324c` |
| [aes](https://crates.io/crates/aes/0.8.4) | 0.8.4 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `33e996382660b2ba` |
| [aes](https://crates.io/crates/aes/0.9.4) | 0.9.4 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `fc794e17e5ea939c` |
| [aes-gcm](https://crates.io/crates/aes-gcm/0.10.3) | 0.10.3 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `e90ad0f8f6fea705` |
| [aes-gcm](https://crates.io/crates/aes-gcm/0.11.1) | 0.11.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `1038b7737a0a04bd` |
| [aho-corasick](https://crates.io/crates/aho-corasick/1.1.5) | 1.1.5 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [alloc-no-stdlib](https://crates.io/crates/alloc-no-stdlib/3.0.0) | 3.0.0 | BSD-3-Clause | `6c91ec82929f91ff` |
| [alloc-stdlib](https://crates.io/crates/alloc-stdlib/0.3.0) | 0.3.0 | BSD-3-Clause | `6c91ec82929f91ff` · [upstream](https://raw.githubusercontent.com/dropbox/rust-alloc-no-stdlib/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE) |
| [anyhow](https://crates.io/crates/anyhow/1.0.104) | 1.0.104 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [argon2](https://crates.io/crates/argon2/0.5.3) | 0.5.3 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `a14b16aef08f15ec` |
| [atomic-waker](https://crates.io/crates/atomic-waker/1.1.2) | 1.1.2 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `30fefc3a7d6a0041`, `20746cc8a2fdc9ca` |
| [base16ct](https://crates.io/crates/base16ct/1.0.0) | 1.0.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `37ddaab5dc3170f9` |
| [base64](https://crates.io/crates/base64/0.22.1) | 0.22.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `6a8da4c78c729176` |
| [base64](https://crates.io/crates/base64/0.23.1) | 0.23.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `2ff8d973431258f8` |
| [base64ct](https://crates.io/crates/base64ct/1.8.3) | 1.8.3 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `79697635de7275c5` |
| [bcrypt-pbkdf](https://crates.io/crates/bcrypt-pbkdf/0.11.0) | 0.11.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `90d5e01b115edfd1` |
| [bit-set](https://crates.io/crates/bit-set/0.8.0) | 0.8.0 | Apache-2.0 OR MIT | `7e1b38c60796dd99`, `4c4e6eed8b86b56f` |
| [bit-vec](https://crates.io/crates/bit-vec/0.8.0) | 0.8.0 | Apache-2.0 OR MIT | `7e1b38c60796dd99`, `4c4e6eed8b86b56f` |
| [bitflags](https://crates.io/crates/bitflags/1.3.2) | 1.3.2 | MIT/Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [bitflags](https://crates.io/crates/bitflags/2.13.2) | 2.13.2 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [blake2](https://crates.io/crates/blake2/0.10.6) | 0.10.6 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `fa3da53430eaad05` |
| [block-buffer](https://crates.io/crates/block-buffer/0.10.4) | 0.10.4 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `5ff5253f2cb9347c` |
| [block-buffer](https://crates.io/crates/block-buffer/0.12.2) | 0.12.2 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `775a3e20a9af7160` |
| [blowfish](https://crates.io/crates/blowfish/0.10.0) | 0.10.0 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `965257a9f492c6c9` |
| [brotli](https://crates.io/crates/brotli/9.1.1) | 9.1.1 | BSD-3-Clause AND MIT | `6c91ec82929f91ff`, `2a57418d6b10947f` |
| [brotli-decompressor](https://crates.io/crates/brotli-decompressor/6.3.1) | 6.3.1 | BSD-3-Clause/MIT | `6c91ec82929f91ff` |
| [bs58](https://crates.io/crates/bs58/0.5.1) | 0.5.1 | MIT/Apache-2.0 | `954f335b8baf5e1a`, `67047503c71f9091` |
| [byteorder](https://crates.io/crates/byteorder/1.5.0) | 1.5.0 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [bytes](https://crates.io/crates/bytes/1.12.1) | 1.12.1 | MIT | `51f778ffff2c0705` |
| [camino](https://crates.io/crates/camino/1.2.6) | 1.2.6 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [cargo-platform](https://crates.io/crates/cargo-platform/0.1.9) | 0.1.9 | MIT OR Apache-2.0 | `1bc86297d0320153`, `30fefc3a7d6a0041` |
| [cargo_metadata](https://crates.io/crates/cargo_metadata/0.19.2) | 0.19.2 | MIT | `30fefc3a7d6a0041` |
| [cfb](https://crates.io/crates/cfb/0.14.0) | 0.14.0 | MIT | `3ce3e2561c6a4cd4` |
| [cfg-if](https://crates.io/crates/cfg-if/1.0.5) | 1.0.5 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `84e1bbfebd74e419` |
| [chacha20](https://crates.io/crates/chacha20/0.10.2) | 0.10.2 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `1038b7737a0a04bd` |
| [chrono](https://crates.io/crates/chrono/0.4.45) | 0.4.45 | MIT OR Apache-2.0 | `ce4a94c006fa5d15` |
| [cipher](https://crates.io/crates/cipher/0.4.4) | 0.4.4 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `92f01fc7ca904e16` |
| [cipher](https://crates.io/crates/cipher/0.5.2) | 0.5.2 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `28afb21f14a032a5` |
| [clipboard-win](https://crates.io/crates/clipboard-win/5.4.3) | 5.4.3 | BSL-1.0 | `8d8291caf1cee26d` · [upstream](https://raw.githubusercontent.com/DoumanAsh/clipboard-win/ed27008ae5d1f10cfbb266de039f0fb35fd05a56/LICENSE) |
| [cmov](https://crates.io/crates/cmov/0.5.4) | 0.5.4 | Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `a1aa15c3898d79b7` |
| [const-oid](https://crates.io/crates/const-oid/0.10.3) | 0.10.3 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `ea753cf1e3ec3e02` |
| [constant_time_eq](https://crates.io/crates/constant_time_eq/0.6.1) | 0.6.1 | CC0-1.0 OR MIT-0 OR Apache-2.0 | `85ad950cce8752f7`, `6d489af6292662d9`, `ee3c852dd133c6ca` |
| [cookie](https://crates.io/crates/cookie/0.18.3) | 0.18.3 | MIT OR Apache-2.0 | `c859d211879e327d`, `47c8d25246e6cb7b` |
| [cpubits](https://crates.io/crates/cpubits/0.1.1) | 0.1.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `34a493355890ad70` |
| [cpufeatures](https://crates.io/crates/cpufeatures/0.2.17) | 0.2.17 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `6334e52844d698f5` |
| [cpufeatures](https://crates.io/crates/cpufeatures/0.3.1) | 0.3.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `ea753cf1e3ec3e02` |
| [crc32fast](https://crates.io/crates/crc32fast/1.5.5) | 1.5.5 | MIT OR Apache-2.0 | `6dc0e068dcf3a5bc`, `9599127e421e1659` |
| [crossbeam-channel](https://crates.io/crates/crossbeam-channel/0.5.17) | 0.5.17 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `5a7d13c6710cdec2`, `d10fa7c720bcb4da` |
| [crossbeam-utils](https://crates.io/crates/crossbeam-utils/0.8.23) | 0.8.23 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `5a7d13c6710cdec2` |
| [crypto-bigint](https://crates.io/crates/crypto-bigint/0.7.12) | 0.7.12 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `d9479c49b689a40d` |
| [crypto-common](https://crates.io/crates/crypto-common/0.1.7) | 0.1.7 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `692b1604961dd580` |
| [crypto-common](https://crates.io/crates/crypto-common/0.2.2) | 0.2.2 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `dec912e37f888cf7` |
| [crypto-primes](https://crates.io/crates/crypto-primes/0.7.2) | 0.7.2 | Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `2398cd7e9a71e562` |
| [cssparser](https://crates.io/crates/cssparser/0.37.0) | 0.37.0 | MPL-2.0 | `4b89d4518bd135ab` |
| [cssparser-macros](https://crates.io/crates/cssparser-macros/0.7.1) | 0.7.1 | MPL-2.0 | `4b89d4518bd135ab` |
| [ctor](https://crates.io/crates/ctor/1.0.13) | 1.0.13 | Apache-2.0 OR MIT | `6dc0e068dcf3a5bc`, `bccaa8b6c09f94e8` |
| [ctr](https://crates.io/crates/ctr/0.10.1) | 0.10.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `f3bd9e2e7745e49d` |
| [ctr](https://crates.io/crates/ctr/0.9.2) | 0.9.2 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `f3bd9e2e7745e49d` |
| [ctutils](https://crates.io/crates/ctutils/0.4.9) | 0.4.9 | Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `44924708b16974ac` |
| [curve25519-dalek](https://crates.io/crates/curve25519-dalek/5.1.0) | 5.1.0 | BSD-3-Clause | `75681f7a0b762fa3` |
| [curve25519-dalek-derive](https://crates.io/crates/curve25519-dalek-derive/0.1.1) | 0.1.1 | MIT/Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [darling](https://crates.io/crates/darling/0.24.1) | 0.24.1 | MIT | `cc8f3c8ab396de7f` |
| [darling_core](https://crates.io/crates/darling_core/0.24.1) | 0.24.1 | MIT | `cc8f3c8ab396de7f` |
| [darling_macro](https://crates.io/crates/darling_macro/0.24.1) | 0.24.1 | MIT | `cc8f3c8ab396de7f` |
| [der](https://crates.io/crates/der/0.8.3) | 0.8.3 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `ea753cf1e3ec3e02` |
| [deranged](https://crates.io/crates/deranged/0.5.9) | 0.5.9 | MIT OR Apache-2.0 | `b4839ecf405b5fa4`, `1b66e3be6894b377` |
| [derive_more](https://crates.io/crates/derive_more/2.1.1) | 2.1.1 | MIT | `4a4d43f3f90d1d8b` |
| [derive_more-impl](https://crates.io/crates/derive_more-impl/2.1.1) | 2.1.1 | MIT | `4a4d43f3f90d1d8b` |
| [des](https://crates.io/crates/des/0.9.0) | 0.9.0 | MIT OR Apache-2.0 | `d6628cde2bfd3fae`, `c576af900417a88d` |
| [digest](https://crates.io/crates/digest/0.10.7) | 0.10.7 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `9c5127ab88e8f55b` |
| [digest](https://crates.io/crates/digest/0.11.3) | 0.11.3 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `c8d7f4fd612a2da8` |
| [dirs](https://crates.io/crates/dirs/7.0.0) | 7.0.0 | MIT OR Apache-2.0 | `74f1c9127a52df2c`, `f25a5b606859d4fa` |
| [dirs-sys](https://crates.io/crates/dirs-sys/0.5.0) | 0.5.0 | MIT OR Apache-2.0 | `74f1c9127a52df2c`, `f25a5b606859d4fa` |
| [displaydoc](https://crates.io/crates/displaydoc/0.2.7) | 0.2.7 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [dom_query](https://crates.io/crates/dom_query/0.28.0) | 0.28.0 | MIT | `8f8eade124ab46b2` |
| [downcast-rs](https://crates.io/crates/downcast-rs/1.2.1) | 1.2.1 | MIT/Apache-2.0 | `7e1b38c60796dd99`, `32979a7dea178015` |
| [dpi](https://crates.io/crates/dpi/0.1.2) | 0.1.2 | Apache-2.0 AND MIT | `6dc0e068dcf3a5bc`, `e07664cb9e316442` |
| [dtoa](https://crates.io/crates/dtoa/1.0.11) | 1.0.11 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [dtoa-short](https://crates.io/crates/dtoa-short/0.3.5) | 0.3.5 | MPL-2.0 | `4b89d4518bd135ab` |
| [dunce](https://crates.io/crates/dunce/1.0.5) | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | `6d489af6292662d9` |
| [dyn-clone](https://crates.io/crates/dyn-clone/1.0.20) | 1.0.20 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [ed25519](https://crates.io/crates/ed25519/3.0.0) | 3.0.0 | Apache-2.0 OR MIT | `f330b45715b8c05a`, `44280199f723689a` |
| [ed25519-dalek](https://crates.io/crates/ed25519-dalek/3.0.0) | 3.0.0 | BSD-3-Clause | `d2778eb7f5d0322f` |
| [equivalent](https://crates.io/crates/equivalent/1.0.3) | 1.0.3 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `4428cd87371acbd4` |
| [erased-serde](https://crates.io/crates/erased-serde/0.4.11) | 0.4.11 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [error-code](https://crates.io/crates/error-code/3.4.0) | 3.4.0 | BSL-1.0 | `8d8291caf1cee26d` |
| [fallible-iterator](https://crates.io/crates/fallible-iterator/0.3.0) | 0.3.0 | MIT/Apache-2.0 | `6dc0e068dcf3a5bc`, `2ff0b8901359ce9b` |
| [fallible-streaming-iterator](https://crates.io/crates/fallible-streaming-iterator/0.1.9) | 0.1.9 | MIT/Apache-2.0 | `6dc0e068dcf3a5bc`, `dfc632cd74cca1e2` |
| [fastrand](https://crates.io/crates/fastrand/2.5.0) | 2.5.0 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [fdeflate](https://crates.io/crates/fdeflate/0.3.7) | 0.3.7 | MIT OR Apache-2.0 | `4bf96504d6e83ce5`, `77949ead506e84e3` |
| [filedescriptor](https://crates.io/crates/filedescriptor/0.8.3) | 0.8.3 | MIT | `0f5e2ba844a4557a` |
| [flate2](https://crates.io/crates/flate2/1.1.11) | 1.1.11 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `1b7402ea003f3186` |
| [fnv](https://crates.io/crates/fnv/1.0.7) | 1.0.7 | Apache-2.0 / MIT | `954f335b8baf5e1a`, `c48b7333c00b9776` |
| [foldhash](https://crates.io/crates/foldhash/0.2.0) | 0.2.0 | Zlib | `b1181a40b2a7b25c` |
| [form_urlencoded](https://crates.io/crates/form_urlencoded/1.2.3) | 1.2.3 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `33ed9a8ecf556f16` |
| [futures-channel](https://crates.io/crates/futures-channel/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [futures-core](https://crates.io/crates/futures-core/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [futures-io](https://crates.io/crates/futures-io/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [futures-macro](https://crates.io/crates/futures-macro/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [futures-sink](https://crates.io/crates/futures-sink/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [futures-task](https://crates.io/crates/futures-task/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [futures-util](https://crates.io/crates/futures-util/0.3.34) | 0.3.34 | MIT OR Apache-2.0 | `27480f391bd92f66`, `b420d8add23b5cf7` |
| [generic-array](https://crates.io/crates/generic-array/0.14.7) | 0.14.7 | MIT | `ad4fcfaf8d5b12b9` |
| [getrandom](https://crates.io/crates/getrandom/0.2.17) | 0.2.17 | MIT OR Apache-2.0 | `e7330bf53074b4a9`, `478d530cbce79fc1` |
| [getrandom](https://crates.io/crates/getrandom/0.3.4) | 0.3.4 | MIT OR Apache-2.0 | `e7330bf53074b4a9`, `73af2019a565c0e6` |
| [getrandom](https://crates.io/crates/getrandom/0.4.3) | 0.4.3 | MIT OR Apache-2.0 | `e7330bf53074b4a9`, `94b1870d380ccf53` |
| [ghash](https://crates.io/crates/ghash/0.5.1) | 0.5.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `fc15b628f1c4fccf` |
| [ghash](https://crates.io/crates/ghash/0.6.0) | 0.6.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `1038b7737a0a04bd` |
| [glob](https://crates.io/crates/glob/0.3.4) | 0.3.4 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [hashbrown](https://crates.io/crates/hashbrown/0.12.3) | 0.12.3 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `ae9791f02f2bbe0c` |
| [hashbrown](https://crates.io/crates/hashbrown/0.17.1) | 0.17.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `ae9791f02f2bbe0c` |
| [hashlink](https://crates.io/crates/hashlink/0.12.2) | 0.12.2 | MIT OR Apache-2.0 | `7e1b38c60796dd99`, `e915669a595b11a2` |
| [heck](https://crates.io/crates/heck/0.5.0) | 0.5.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `033a9383ff21d1e4` |
| [hex](https://crates.io/crates/hex/0.4.3) | 0.4.3 | MIT OR Apache-2.0 | `6dc0e068dcf3a5bc`, `9dde4a6ad4966063` |
| [hmac](https://crates.io/crates/hmac/0.13.0) | 0.13.0 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `9c5127ab88e8f55b` |
| [html5ever](https://crates.io/crates/html5ever/0.39.0) | 0.39.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `35af0fd883383c93` |
| [http](https://crates.io/crates/http/1.5.0) | 1.5.0 | MIT OR Apache-2.0 | `881c9fe2d29b216a`, `f47894ff9c86dc7e` |
| [http-body](https://crates.io/crates/http-body/1.1.0) | 1.1.0 | MIT | `57f841bc9767b5b8` |
| [http-body-util](https://crates.io/crates/http-body-util/0.1.5) | 0.1.5 | MIT | `57f841bc9767b5b8` |
| [httparse](https://crates.io/crates/httparse/1.10.1) | 1.10.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `8502803cebb30a72` |
| [hybrid-array](https://crates.io/crates/hybrid-array/0.4.15) | 0.4.15 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `a1aa15c3898d79b7` |
| [hyper](https://crates.io/crates/hyper/1.12.0) | 1.12.0 | MIT | `05f344491a7d18e1` |
| [hyper-tls](https://crates.io/crates/hyper-tls/0.6.0) | 0.6.0 | MIT/Apache-2.0 | `954f335b8baf5e1a`, `ef31af832fed9fa9` |
| [hyper-util](https://crates.io/crates/hyper-util/0.1.21) | 0.1.21 | MIT | `e7d622e4783e8c97` |
| [ico](https://crates.io/crates/ico/0.6.0) | 0.6.0 | MIT | `95573f040b56af53` |
| [icu_collections](https://crates.io/crates/icu_collections/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [icu_locale_core](https://crates.io/crates/icu_locale_core/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [icu_normalizer](https://crates.io/crates/icu_normalizer/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [icu_normalizer_data](https://crates.io/crates/icu_normalizer_data/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [icu_properties](https://crates.io/crates/icu_properties/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [icu_properties_data](https://crates.io/crates/icu_properties_data/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [icu_provider](https://crates.io/crates/icu_provider/2.4.0) | 2.4.0 | Unicode-3.0 | `cde87abe221f413f` |
| [ident_case](https://crates.io/crates/ident_case/1.0.1) | 1.0.1 | MIT/Apache-2.0 | `1847e0e0698142ed` |
| [idna](https://crates.io/crates/idna/1.1.0) | 1.1.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `7a8093fb4a93f23e` |
| [idna_adapter](https://crates.io/crates/idna_adapter/1.2.2) | 1.2.2 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `0d8a0aecbcbaf057` |
| [indexmap](https://crates.io/crates/indexmap/1.9.3) | 1.9.3 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `4f2ac128e429d964` |
| [indexmap](https://crates.io/crates/indexmap/2.14.2) | 2.14.2 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `4f2ac128e429d964` |
| [infer](https://crates.io/crates/infer/0.22.0) | 0.22.0 | MIT | `7804ded9273b80f1` |
| [inout](https://crates.io/crates/inout/0.1.4) | 0.1.4 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `71366a4092ad07b6` |
| [inout](https://crates.io/crates/inout/0.2.6) | 0.2.6 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `13ec53eb1d4da14c` |
| [ipnet](https://crates.io/crates/ipnet/2.12.2) | 2.12.2 | MIT OR Apache-2.0 | `9d8e882729a53481`, `c935506fff2ef821` |
| [itoa](https://crates.io/crates/itoa/1.0.19) | 1.0.19 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [jiff](https://crates.io/crates/jiff/0.2.43) | 0.2.43 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [jiff-core](https://crates.io/crates/jiff-core/0.1.5) | 0.1.5 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [jiff-tzdb](https://crates.io/crates/jiff-tzdb/0.1.9) | 0.1.9 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [jiff-tzdb-platform](https://crates.io/crates/jiff-tzdb-platform/0.1.3) | 0.1.3 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [json-patch](https://crates.io/crates/json-patch/4.2.0) | 4.2.0 | MIT/Apache-2.0 | `6dc0e068dcf3a5bc`, `19328c46c44f54ce` |
| [jsonptr](https://crates.io/crates/jsonptr/0.7.1) | 0.7.1 | MIT OR Apache-2.0 | `5f89ce4ac63b1c60`, `055a1711063672c8` |
| [keccak](https://crates.io/crates/keccak/0.2.2) | 0.2.2 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `836ed921bbad486c` |
| [keyboard-types](https://crates.io/crates/keyboard-types/0.8.3) | 0.8.3 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `31dbbab009f1b2e5` |
| [keyring](https://crates.io/crates/keyring/3.6.3) | 3.6.3 | MIT OR Apache-2.0 | `6205fe4502daf35e`, `b5e6923cd7c0e4a4` |
| [lazy_static](https://crates.io/crates/lazy_static/1.5.1) | 1.5.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [libc](https://crates.io/crates/libc/0.2.191) | 0.2.191 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `c96302294382bf16` |
| [libsqlite3-sys](https://crates.io/crates/libsqlite3-sys/0.40.0) | 0.40.0 | MIT | `6061b8ea5b16d94a` |
| [libssh2-sys](https://crates.io/crates/libssh2-sys/0.3.4) | 0.3.4 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `84e1bbfebd74e419` |
| [libz-sys](https://crates.io/crates/libz-sys/1.1.33) | 1.1.33 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `0a77b584db844473` |
| [litemap](https://crates.io/crates/litemap/0.8.3) | 0.8.3 | Unicode-3.0 | `cde87abe221f413f` |
| [lock_api](https://crates.io/crates/lock_api/0.4.14) | 0.4.14 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `8d1f81ea4e87111d` |
| [log](https://crates.io/crates/log/0.4.35) | 0.4.35 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [markup5ever](https://crates.io/crates/markup5ever/0.39.0) | 0.39.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `35af0fd883383c93` |
| [memchr](https://crates.io/crates/memchr/2.8.3) | 2.8.3 | Unlicense OR MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [mime](https://crates.io/crates/mime/0.3.18) | 0.3.18 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `a302dc760d97dc62` |
| [miniz_oxide](https://crates.io/crates/miniz_oxide/0.8.9) | 0.8.9 | MIT OR Zlib OR Apache-2.0 | `7427abc630365f63`, `4bf96504d6e83ce5`, `ac9859ce4e9a80a4`, `eac3911cc3d41ffb` |
| [miniz_oxide](https://crates.io/crates/miniz_oxide/0.9.1) | 0.9.1 | MIT OR Zlib OR Apache-2.0 | `7427abc630365f63`, `4bf96504d6e83ce5`, `ac9859ce4e9a80a4`, `eac3911cc3d41ffb` |
| [mio](https://crates.io/crates/mio/1.2.4) | 1.2.4 | MIT | `c804065b0956d00a` |
| [ml-dsa](https://crates.io/crates/ml-dsa/0.1.2) | 0.1.2 | Apache-2.0 OR MIT | `570e505cb148758c`, `d61ccc9068807539` |
| [module-lattice](https://crates.io/crates/module-lattice/0.2.6) | 0.2.6 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `18a3f513c0150f57` |
| [muda](https://crates.io/crates/muda/0.20.0) | 0.20.0 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `859a90323b684e46`, `b99f9d43803f2ac9` |
| [native-tls](https://crates.io/crates/native-tls/0.2.18) | 0.2.18 | MIT OR Apache-2.0 | `6dc0e068dcf3a5bc`, `d826e1bb47ee79e2` |
| [new_debug_unreachable](https://crates.io/crates/new_debug_unreachable/1.0.6) | 1.0.6 | MIT | `42d8a095dbffdf17` |
| [nix](https://crates.io/crates/nix/0.28.0) | 0.28.0 | MIT | `b9b039b5058cfe96` |
| [num-conv](https://crates.io/crates/num-conv/0.2.2) | 0.2.2 | MIT OR Apache-2.0 | `4bf96504d6e83ce5`, `4d83b119f786daf6` |
| [num-traits](https://crates.io/crates/num-traits/0.2.19) | 0.2.19 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [once_cell](https://crates.io/crates/once_cell/1.21.4) | 1.21.4 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [opaque-debug](https://crates.io/crates/opaque-debug/0.3.1) | 0.3.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `7873dbb4b8660923` |
| [openssl-sys](https://crates.io/crates/openssl-sys/0.9.118) | 0.9.118 | MIT | `84e1bbfebd74e419` |
| [option-ext](https://crates.io/crates/option-ext/0.2.0) | 0.2.0 | MPL-2.0 | `86cf9656479f1edb` |
| [parking_lot](https://crates.io/crates/parking_lot/0.12.5) | 0.12.5 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `8d1f81ea4e87111d` |
| [parking_lot_core](https://crates.io/crates/parking_lot_core/0.9.12) | 0.9.12 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `8d1f81ea4e87111d` |
| [password-hash](https://crates.io/crates/password-hash/0.5.0) | 0.5.0 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `8a87674755cec4fe` |
| [pbkdf2](https://crates.io/crates/pbkdf2/0.13.0) | 0.13.0 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `d1fd0ccf6437209a` |
| [pem-rfc7468](https://crates.io/crates/pem-rfc7468/1.0.0) | 1.0.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `52e2ebc2e3f50856` |
| [percent-encoding](https://crates.io/crates/percent-encoding/2.3.2) | 2.3.2 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `7a8093fb4a93f23e` |
| [phf](https://crates.io/crates/phf/0.13.1) | 0.13.1 | MIT | `ec5d7c32366268f1` |
| [phf_generator](https://crates.io/crates/phf_generator/0.13.1) | 0.13.1 | MIT | `ec5d7c32366268f1` |
| [phf_macros](https://crates.io/crates/phf_macros/0.13.1) | 0.13.1 | MIT | `ec5d7c32366268f1` |
| [phf_shared](https://crates.io/crates/phf_shared/0.13.1) | 0.13.1 | MIT | `ec5d7c32366268f1` |
| [pin-project-lite](https://crates.io/crates/pin-project-lite/0.2.19) | 0.2.19 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `30fefc3a7d6a0041` |
| [pkcs8](https://crates.io/crates/pkcs8/0.11.0) | 0.11.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `ea753cf1e3ec3e02` |
| [plist](https://crates.io/crates/plist/1.10.3) | 1.10.3 | MIT | `5b0ae40d1a35f7ae` |
| [png](https://crates.io/crates/png/0.18.1) | 0.18.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `80cdd90699e446ab` |
| [poly1305](https://crates.io/crates/poly1305/0.9.1) | 0.9.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `e08992607b738490` |
| [polyval](https://crates.io/crates/polyval/0.6.2) | 0.6.2 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `3dad7b7974471e2c` |
| [polyval](https://crates.io/crates/polyval/0.7.3) | 0.7.3 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `1038b7737a0a04bd` |
| [portable-pty](https://crates.io/crates/portable-pty/0.9.0) | 0.9.0 | MIT | `0f5e2ba844a4557a` |
| [potential_utf](https://crates.io/crates/potential_utf/0.1.6) | 0.1.6 | Unicode-3.0 | `cde87abe221f413f` |
| [powerfmt](https://crates.io/crates/powerfmt/0.2.1) | 0.2.1 | MIT OR Apache-2.0 | `4b05c4b43039d82b`, `6e972f314e81b300` |
| [ppv-lite86](https://crates.io/crates/ppv-lite86/0.2.21) | 0.2.21 | MIT OR Apache-2.0 | `f0a559a114200228`, `b2a541f10560a218` |
| [precomputed-hash](https://crates.io/crates/precomputed-hash/0.1.1) | 0.1.1 | MIT | `695de7436b470fd9` |
| [proc-macro2](https://crates.io/crates/proc-macro2/1.0.107) | 1.0.107 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [quick-xml](https://crates.io/crates/quick-xml/0.42.0) | 0.42.0 | MIT | `12bfa73c9eacbe1e` |
| [quote](https://crates.io/crates/quote/1.0.47) | 1.0.47 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [rand](https://crates.io/crates/rand/0.8.8) | 0.8.8 | MIT OR Apache-2.0 | `2411d70acb18e15a`, `fee4d7ce394c9161`, `cc367a7134c2b07d` |
| [rand_chacha](https://crates.io/crates/rand_chacha/0.3.1) | 0.3.1 | MIT OR Apache-2.0 | `2411d70acb18e15a`, `e7330bf53074b4a9`, `cc367a7134c2b07d` |
| [rand_core](https://crates.io/crates/rand_core/0.10.1) | 0.10.1 | MIT OR Apache-2.0 | `c9027c55c9307b0c`, `179c83ef07a51414`, `704f0e5f1c848609` |
| [rand_core](https://crates.io/crates/rand_core/0.6.4) | 0.6.4 | MIT OR Apache-2.0 | `2411d70acb18e15a`, `179c83ef07a51414`, `cc367a7134c2b07d` |
| [raw-window-handle](https://crates.io/crates/raw-window-handle/0.6.2) | 0.6.2 | MIT OR Apache-2.0 OR Zlib | `4bf96504d6e83ce5`, `aa69fda6dd940f9f`, `81976b4834c3cbdd` |
| [ref-cast](https://crates.io/crates/ref-cast/1.0.27) | 1.0.27 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [ref-cast-impl](https://crates.io/crates/ref-cast-impl/1.0.27) | 1.0.27 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [regex](https://crates.io/crates/regex/1.13.1) | 1.13.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [regex-automata](https://crates.io/crates/regex-automata/0.4.18) | 0.4.18 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [regex-syntax](https://crates.io/crates/regex-syntax/0.8.11) | 0.8.11 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `14435fbcd271e278` |
| [reqwest](https://crates.io/crates/reqwest/0.13.5) | 0.13.5 | MIT OR Apache-2.0 | `5c3866f31ed28362`, `bde59a7e336fcb58` |
| [rfd](https://crates.io/crates/rfd/0.17.2) | 0.17.2 | MIT | `1a6dd9555214dc74` |
| [rsa](https://crates.io/crates/rsa/0.10.0) | 0.10.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [rusqlite](https://crates.io/crates/rusqlite/0.43.0) | 0.43.0 | MIT | `6061b8ea5b16d94a` |
| [rustc-hash](https://crates.io/crates/rustc-hash/2.1.3) | 2.1.3 | Apache-2.0 OR MIT | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [rustls-pki-types](https://crates.io/crates/rustls-pki-types/1.16.0) | 1.16.0 | MIT OR Apache-2.0 | `430e912c26cec30c`, `c5e7f780f961f850` |
| [same-file](https://crates.io/crates/same-file/1.0.6) | 1.0.6 | Unlicense/MIT | `65314a6c96683f76`, `739620ea44ad8f99`, `ca2abdf695884c77` |
| [schannel](https://crates.io/crates/schannel/0.1.30) | 0.1.30 | MIT | `1ecbb241444ad7fe` |
| [schemars](https://crates.io/crates/schemars/0.8.22) | 0.8.22 | MIT | `1ddb39b2b497012f` |
| [schemars](https://crates.io/crates/schemars/0.9.0) | 0.9.0 | MIT | `1ddb39b2b497012f` |
| [schemars](https://crates.io/crates/schemars/1.2.3) | 1.2.3 | MIT | `1ddb39b2b497012f` |
| [schemars_derive](https://crates.io/crates/schemars_derive/0.8.22) | 0.8.22 | MIT | `1ddb39b2b497012f` |
| [scopeguard](https://crates.io/crates/scopeguard/1.2.0) | 1.2.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `1a6aa2616e740569` |
| [sec1](https://crates.io/crates/sec1/0.8.1) | 0.8.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `d9479c49b689a40d` |
| [selectors](https://crates.io/crates/selectors/0.38.0) | 0.38.0 | MPL-2.0 | `4b89d4518bd135ab` · [upstream](https://www.mozilla.org/media/MPL/2.0/index.815ca599c9df.txt) |
| [semver](https://crates.io/crates/semver/1.0.28) | 1.0.28 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde](https://crates.io/crates/serde/1.0.229) | 1.0.229 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde-untagged](https://crates.io/crates/serde-untagged/0.1.9) | 0.1.9 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde_core](https://crates.io/crates/serde_core/1.0.229) | 1.0.229 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde_derive](https://crates.io/crates/serde_derive/1.0.229) | 1.0.229 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde_derive_internals](https://crates.io/crates/serde_derive_internals/0.29.1) | 0.29.1 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde_json](https://crates.io/crates/serde_json/1.0.157) | 1.0.157 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde_repr](https://crates.io/crates/serde_repr/0.1.21) | 0.1.21 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [serde_spanned](https://crates.io/crates/serde_spanned/1.1.3) | 1.1.3 | MIT OR Apache-2.0 | `9b689eac99cd7407`, `4498464c2864825d` |
| [serde_with](https://crates.io/crates/serde_with/3.24.0) | 3.24.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `fdd1c2117bcf8157` |
| [serde_with_macros](https://crates.io/crates/serde_with_macros/3.24.0) | 3.24.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `fdd1c2117bcf8157` |
| [serdect](https://crates.io/crates/serdect/0.4.3) | 0.4.3 | Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `8b910b043113138b` |
| [serial2](https://crates.io/crates/serial2/0.2.39) | 0.2.39 | BSD-2-Clause OR Apache-2.0 | `948aecf4f9529885`, `8b151c0d91e8ce8c` |
| [serialize-to-javascript](https://crates.io/crates/serialize-to-javascript/0.1.2) | 0.1.2 | MIT OR Apache-2.0 | `283ea6cc2997a1a7`, `777eb7417541b414` |
| [serialize-to-javascript-impl](https://crates.io/crates/serialize-to-javascript-impl/0.1.2) | 0.1.2 | MIT OR Apache-2.0 | `283ea6cc2997a1a7`, `777eb7417541b414` |
| [serialport](https://crates.io/crates/serialport/4.10.1) | 4.10.1 | MPL-2.0 | `91fb654320aad7d7` |
| [servo_arc](https://crates.io/crates/servo_arc/0.4.3) | 0.4.3 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `30fefc3a7d6a0041` |
| [sha2](https://crates.io/crates/sha2/0.10.9) | 0.10.9 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `4031faf6212ee744` |
| [sha2](https://crates.io/crates/sha2/0.11.3) | 0.11.3 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `535a6aa345e8622e` |
| [shake](https://crates.io/crates/shake/0.1.0) | 0.1.0 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `fab426eeec7afa5f` |
| [shared_library](https://crates.io/crates/shared_library/0.1.9) | 0.1.9 | Apache-2.0/MIT | `7e1b38c60796dd99`, `1c07d19ccbe25786` |
| [shell-words](https://crates.io/crates/shell-words/1.1.1) | 1.1.1 | MIT/Apache-2.0 | `c7f51f2c5828fbbc`, `104b7fa3c2134e36` |
| [signature](https://crates.io/crates/signature/3.0.0) | 3.0.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `44280199f723689a` |
| [simd-adler32](https://crates.io/crates/simd-adler32/0.3.10) | 0.3.10 | MIT | `627eff66d6c4b984` |
| [siphasher](https://crates.io/crates/siphasher/1.0.4) | 1.0.4 | MIT OR Apache-2.0 | `24e26e8fb783e2db`, `283ea6cc2997a1a7`, `21a2121221d2a35d` |
| [slab](https://crates.io/crates/slab/0.4.12) | 0.4.12 | MIT | `12c7116c4425c559` |
| [smallvec](https://crates.io/crates/smallvec/1.16.5) | 1.16.5 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `7f194ae45c2525a5` |
| [socket2](https://crates.io/crates/socket2/0.6.5) | 0.6.5 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `84e1bbfebd74e419` |
| [softbuffer](https://crates.io/crates/softbuffer/0.4.8) | 0.4.8 | MIT OR Apache-2.0 | `1fc3bc7f4a1b9e2f`, `f8babf2965a40be2` |
| [spki](https://crates.io/crates/spki/0.8.1) | 0.8.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `d9479c49b689a40d` |
| [sponge-cursor](https://crates.io/crates/sponge-cursor/0.1.0) | 0.1.0 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `fab426eeec7afa5f` |
| [ssh-cipher](https://crates.io/crates/ssh-cipher/0.4.0) | 0.4.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `34a493355890ad70` |
| [ssh-derive](https://crates.io/crates/ssh-derive/0.4.1) | 0.4.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `ade0dc20c2ed77b6` |
| [ssh-encoding](https://crates.io/crates/ssh-encoding/0.4.1) | 0.4.1 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `d9479c49b689a40d` |
| [ssh-key](https://crates.io/crates/ssh-key/0.7.0) | 0.7.0 | Apache-2.0 OR MIT | `e8541ea93f027a6c`, `d9479c49b689a40d` |
| [ssh2](https://crates.io/crates/ssh2/0.9.7) | 0.9.7 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `84e1bbfebd74e419` |
| [stable_deref_trait](https://crates.io/crates/stable_deref_trait/1.2.1) | 1.2.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `5e05b024f653a5ce` |
| [string_cache](https://crates.io/crates/string_cache/0.9.0) | 0.9.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `3bfacc197ff245b6` |
| [strsim](https://crates.io/crates/strsim/0.11.1) | 0.11.1 | MIT | `8fd8980cab8977a5` |
| [subtle](https://crates.io/crates/subtle/2.6.1) | 2.6.1 | BSD-3-Clause | `24fa06d8eae3c3ba` |
| [syn](https://crates.io/crates/syn/2.0.119) | 2.0.119 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [syn](https://crates.io/crates/syn/3.0.10) | 3.0.10 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [sync_wrapper](https://crates.io/crates/sync_wrapper/1.0.2) | 1.0.2 | Apache-2.0 | `4bf96504d6e83ce5` |
| [synstructure](https://crates.io/crates/synstructure/0.14.0) | 0.14.0 | MIT | `3a036676ec8c0dba` |
| [tao](https://crates.io/crates/tao/0.37.2) | 0.37.2 | Apache-2.0 | `6dc0e068dcf3a5bc`, `28694f36acab4f50` |
| [tauri](https://crates.io/crates/tauri/2.12.5) | 2.12.5 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-codegen](https://crates.io/crates/tauri-codegen/2.7.4) | 2.7.4 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-macros](https://crates.io/crates/tauri-macros/2.7.4) | 2.7.4 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-plugin-dialog](https://crates.io/crates/tauri-plugin-dialog/2.8.4) | 2.8.4 | Apache-2.0 OR MIT | `eb8a6c84630461b3`, `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-plugin-fs](https://crates.io/crates/tauri-plugin-fs/2.7.1) | 2.7.1 | Apache-2.0 OR MIT | `eb8a6c84630461b3`, `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-runtime](https://crates.io/crates/tauri-runtime/2.12.2) | 2.12.2 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-runtime-wry](https://crates.io/crates/tauri-runtime-wry/2.12.3) | 2.12.3 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tauri-utils](https://crates.io/crates/tauri-utils/2.10.2) | 2.10.2 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53` |
| [tempfile](https://crates.io/crates/tempfile/3.27.0) | 3.27.0 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `7bdd5c5e8ad0c973` |
| [tendril](https://crates.io/crates/tendril/0.5.1) | 0.5.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `dfa7fbad0178fda1` |
| [thiserror](https://crates.io/crates/thiserror/1.0.69) | 1.0.69 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [thiserror](https://crates.io/crates/thiserror/2.0.21) | 2.0.21 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [thiserror-impl](https://crates.io/crates/thiserror-impl/1.0.69) | 1.0.69 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [thiserror-impl](https://crates.io/crates/thiserror-impl/2.0.21) | 2.0.21 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [time](https://crates.io/crates/time/0.3.55) | 0.3.55 | MIT OR Apache-2.0 | `4bf96504d6e83ce5`, `7fdbca77dec6709a` |
| [time-core](https://crates.io/crates/time-core/0.1.9) | 0.1.9 | MIT OR Apache-2.0 | `4bf96504d6e83ce5`, `7fdbca77dec6709a` |
| [time-macros](https://crates.io/crates/time-macros/0.2.32) | 0.2.32 | MIT OR Apache-2.0 | `4bf96504d6e83ce5`, `7fdbca77dec6709a` |
| [tinystr](https://crates.io/crates/tinystr/0.8.5) | 0.8.5 | Unicode-3.0 | `cde87abe221f413f` |
| [tinyvec](https://crates.io/crates/tinyvec/1.13.3) | 1.13.3 | Zlib OR Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `bccaa8b6c09f94e8`, `943f36fd309fb5ea` |
| [tokio](https://crates.io/crates/tokio/1.54.1) | 1.54.1 | MIT | `3e1bef82aa0dfee4` |
| [tokio-native-tls](https://crates.io/crates/tokio-native-tls/0.3.1) | 0.3.1 | MIT | `c1e08ee9a7288bf6` |
| [tokio-util](https://crates.io/crates/tokio-util/0.7.20) | 0.7.20 | MIT | `3e1bef82aa0dfee4` |
| [toml](https://crates.io/crates/toml/1.2.1+spec-1.1.0) | 1.2.1+spec-1.1.0 | MIT OR Apache-2.0 | `9b689eac99cd7407`, `4498464c2864825d` |
| [toml_datetime](https://crates.io/crates/toml_datetime/1.1.3+spec-1.1.0) | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | `9b689eac99cd7407`, `4498464c2864825d` |
| [toml_parser](https://crates.io/crates/toml_parser/1.1.5+spec-1.1.0) | 1.1.5+spec-1.1.0 | MIT OR Apache-2.0 | `9b689eac99cd7407`, `4498464c2864825d` |
| [toml_writer](https://crates.io/crates/toml_writer/1.2.0+spec-1.1.0) | 1.2.0+spec-1.1.0 | MIT OR Apache-2.0 | `9b689eac99cd7407`, `4498464c2864825d` |
| [tower](https://crates.io/crates/tower/0.5.3) | 0.5.3 | MIT | `da6b30502badfa05` |
| [tower-http](https://crates.io/crates/tower-http/0.6.11) | 0.6.11 | MIT | `edd4b164997f6709` |
| [tower-layer](https://crates.io/crates/tower-layer/0.3.3) | 0.3.3 | MIT | `da6b30502badfa05` |
| [tower-service](https://crates.io/crates/tower-service/0.3.3) | 0.3.3 | MIT | `da6b30502badfa05` |
| [tracing](https://crates.io/crates/tracing/0.1.44) | 0.1.44 | MIT | `c1e08ee9a7288bf6` |
| [tracing-core](https://crates.io/crates/tracing-core/0.1.36) | 0.1.36 | MIT | `c1e08ee9a7288bf6` |
| [tray-icon](https://crates.io/crates/tray-icon/0.25.1) | 0.25.1 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `859a90323b684e46`, `6c1e5d0ccf5e8951` |
| [try-lock](https://crates.io/crates/try-lock/0.2.5) | 0.2.5 | MIT | `381f992f70f7089d` |
| [typed-path](https://crates.io/crates/typed-path/0.13.0) | 0.13.0 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [typeid](https://crates.io/crates/typeid/1.0.3) | 1.0.3 | MIT OR Apache-2.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041` |
| [typenum](https://crates.io/crates/typenum/1.20.1) | 1.20.1 | MIT OR Apache-2.0 | `db11fec9946737df`, `65dc2a869ff7fe71`, `87ebb37988efc328` |
| [unicode-ident](https://crates.io/crates/unicode-ident/1.0.27) | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | `85ad950cce8752f7`, `30fefc3a7d6a0041`, `361d7912957842f2` |
| [unicode-segmentation](https://crates.io/crates/unicode-segmentation/1.13.3) | 1.13.3 | MIT OR Apache-2.0 | `20cec30ad7780437`, `954f335b8baf5e1a`, `033a9383ff21d1e4` |
| [universal-hash](https://crates.io/crates/universal-hash/0.5.1) | 0.5.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `7cfd98aeed13ac52` |
| [universal-hash](https://crates.io/crates/universal-hash/0.6.1) | 0.6.1 | MIT OR Apache-2.0 | `e8541ea93f027a6c`, `5f934370168b8ded` |
| [url](https://crates.io/crates/url/2.5.9) | 2.5.9 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `7a8093fb4a93f23e` |
| [urlpattern](https://crates.io/crates/urlpattern/0.6.0) | 0.6.0 | MIT | `f2459c4b106b4bee` |
| [utf8_iter](https://crates.io/crates/utf8_iter/1.1.0) | 1.1.0 | Apache-2.0 OR MIT | `76c0e37c107dd35a`, `283ea6cc2997a1a7`, `7dc2f64024477c92` |
| [utf_types](https://crates.io/crates/utf_types/1.0.0) | 1.0.0 | Apache-2.0 OR MIT | `48fb3f740d1502ea`, `283ea6cc2997a1a7`, `7dc2f64024477c92` |
| [uuid](https://crates.io/crates/uuid/1.29.2) | 1.29.2 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `11cd7e6caed4b237` |
| [walkdir](https://crates.io/crates/walkdir/2.5.0) | 2.5.0 | Unlicense/MIT | `65314a6c96683f76`, `154c1af2b38e25e5`, `ca2abdf695884c77` |
| [want](https://crates.io/crates/want/0.3.2) | 0.3.2 | MIT | `f7dfffe03f9faba8` |
| [web-time](https://crates.io/crates/web-time/1.1.0) | 1.1.0 | MIT OR Apache-2.0 | `b7bb0c98ad20c5e4`, `32ae0b6c9e4c00e6` |
| [web_atoms](https://crates.io/crates/web_atoms/0.2.6) | 0.2.6 | MIT OR Apache-2.0 | `954f335b8baf5e1a`, `35af0fd883383c93` |
| [webview2-com](https://crates.io/crates/webview2-com/0.39.1) | 0.39.1 | MIT | `008f1b11c6d18763` · [upstream](https://raw.githubusercontent.com/wravery/webview2-rs/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE) |
| [webview2-com-macros](https://crates.io/crates/webview2-com-macros/0.8.1) | 0.8.1 | MIT | `008f1b11c6d18763` · [upstream](https://raw.githubusercontent.com/wravery/webview2-rs/dffa41a8a46d3f5565eefbff2de57d38d399f158/LICENSE) |
| [webview2-com-sys](https://crates.io/crates/webview2-com-sys/0.39.1) | 0.39.1 | MIT | `008f1b11c6d18763` · [upstream](https://raw.githubusercontent.com/wravery/webview2-rs/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE) |
| [winapi](https://crates.io/crates/winapi/0.3.9) | 0.3.9 | MIT/Apache-2.0 | `6dc0e068dcf3a5bc`, `2d01145596179ab6` |
| [winapi-util](https://crates.io/crates/winapi-util/0.1.11) | 0.1.11 | Unlicense OR MIT | `65314a6c96683f76`, `739620ea44ad8f99`, `ca2abdf695884c77` |
| [window-vibrancy](https://crates.io/crates/window-vibrancy/0.8.1) | 0.8.1 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `b46700117441967d`, `bb8278137f730fd0` |
| [windows](https://crates.io/crates/windows/0.62.2) | 0.62.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-collections](https://crates.io/crates/windows-collections/0.3.2) | 0.3.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-core](https://crates.io/crates/windows-core/0.62.2) | 0.62.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-future](https://crates.io/crates/windows-future/0.3.2) | 0.3.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-implement](https://crates.io/crates/windows-implement/0.60.2) | 0.60.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-interface](https://crates.io/crates/windows-interface/0.59.3) | 0.59.3 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-link](https://crates.io/crates/windows-link/0.2.1) | 0.2.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-numerics](https://crates.io/crates/windows-numerics/0.3.1) | 0.3.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-registry](https://crates.io/crates/windows-registry/0.6.1) | 0.6.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-result](https://crates.io/crates/windows-result/0.4.1) | 0.4.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-strings](https://crates.io/crates/windows-strings/0.5.1) | 0.5.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-sys](https://crates.io/crates/windows-sys/0.52.0) | 0.52.0 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-sys](https://crates.io/crates/windows-sys/0.60.2) | 0.60.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-sys](https://crates.io/crates/windows-sys/0.61.2) | 0.61.2 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-targets](https://crates.io/crates/windows-targets/0.52.6) | 0.52.6 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-targets](https://crates.io/crates/windows-targets/0.53.5) | 0.53.5 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-threading](https://crates.io/crates/windows-threading/0.2.1) | 0.2.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows-version](https://crates.io/crates/windows-version/0.1.7) | 0.1.7 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows_x86_64_msvc](https://crates.io/crates/windows_x86_64_msvc/0.52.6) | 0.52.6 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [windows_x86_64_msvc](https://crates.io/crates/windows_x86_64_msvc/0.53.1) | 0.53.1 | MIT OR Apache-2.0 | `783829b43aacb86c`, `ff82c90f84945c60` |
| [winnow](https://crates.io/crates/winnow/1.0.5) | 1.0.5 | MIT | `8793aa4141de4b16` |
| [winreg](https://crates.io/crates/winreg/0.10.1) | 0.10.1 | MIT | `d9ba37d9bbdf711b` |
| [writeable](https://crates.io/crates/writeable/0.6.4) | 0.6.4 | Unicode-3.0 | `cde87abe221f413f` |
| [wry](https://crates.io/crates/wry/0.57.2) | 0.57.2 | Apache-2.0 OR MIT | `954f335b8baf5e1a`, `86eb6a41ef640b92`, `26235c41e314fb0d` |
| [yoke](https://crates.io/crates/yoke/0.8.4) | 0.8.4 | Unicode-3.0 | `cde87abe221f413f` |
| [yoke-derive](https://crates.io/crates/yoke-derive/0.8.4) | 0.8.4 | Unicode-3.0 | `cde87abe221f413f` |
| [zerocopy](https://crates.io/crates/zerocopy/0.8.63) | 0.8.63 | BSD-2-Clause OR Apache-2.0 OR MIT | `98ed0ad9db8a7295`, `47248d1ec833e077`, `a03d4daa4f46496a` |
| [zerofrom](https://crates.io/crates/zerofrom/0.1.8) | 0.1.8 | Unicode-3.0 | `cde87abe221f413f` |
| [zerofrom-derive](https://crates.io/crates/zerofrom-derive/0.1.8) | 0.1.8 | Unicode-3.0 | `cde87abe221f413f` |
| [zeroize](https://crates.io/crates/zeroize/1.9.1) | 1.9.1 | Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `836ed921bbad486c` |
| [zeroize_derive](https://crates.io/crates/zeroize_derive/1.5.0) | 1.5.0 | Apache-2.0 OR MIT | `283ea6cc2997a1a7`, `1038b7737a0a04bd` |
| [zerotrie](https://crates.io/crates/zerotrie/0.2.5) | 0.2.5 | Unicode-3.0 | `cde87abe221f413f` |
| [zerovec](https://crates.io/crates/zerovec/0.11.9) | 0.11.9 | Unicode-3.0 | `cde87abe221f413f` |
| [zerovec-derive](https://crates.io/crates/zerovec-derive/0.11.7) | 0.11.7 | Unicode-3.0 | `cde87abe221f413f` |
| [zip](https://crates.io/crates/zip/9.5.1) | 9.5.1 | MIT | `6ac8711fb340c62c` |
| [zlib-rs](https://crates.io/crates/zlib-rs/0.6.8) | 0.6.8 | Zlib | `6ddf0fba55d4ce67` |
| [zmij](https://crates.io/crates/zmij/1.0.23) | 1.0.23 | MIT | `30fefc3a7d6a0041` |

### JavaScript

| Package | Version | Declared license | License and notices |
|---|---|---|---|
| [@babel/runtime](https://www.npmjs.com/package/@babel/runtime/v/7.29.14) | 7.29.14 | MIT | `8f08c824b2bb54ed` |
| [@codemirror/autocomplete](https://www.npmjs.com/package/@codemirror/autocomplete/v/6.20.4) | 6.20.4 | MIT | `b176a97483acf9db` |
| [@codemirror/commands](https://www.npmjs.com/package/@codemirror/commands/v/6.11.1) | 6.11.1 | MIT | `b176a97483acf9db` |
| [@codemirror/lang-css](https://www.npmjs.com/package/@codemirror/lang-css/v/6.3.1) | 6.3.1 | MIT | `b176a97483acf9db` |
| [@codemirror/lang-html](https://www.npmjs.com/package/@codemirror/lang-html/v/6.4.12) | 6.4.12 | MIT | `b176a97483acf9db` |
| [@codemirror/lang-javascript](https://www.npmjs.com/package/@codemirror/lang-javascript/v/6.2.5) | 6.2.5 | MIT | `b176a97483acf9db` |
| [@codemirror/lang-json](https://www.npmjs.com/package/@codemirror/lang-json/v/6.0.2) | 6.0.2 | MIT | `b176a97483acf9db` |
| [@codemirror/lang-python](https://www.npmjs.com/package/@codemirror/lang-python/v/6.2.1) | 6.2.1 | MIT | `b176a97483acf9db` |
| [@codemirror/lang-sql](https://www.npmjs.com/package/@codemirror/lang-sql/v/6.10.0) | 6.10.0 | MIT | `b176a97483acf9db` |
| [@codemirror/language](https://www.npmjs.com/package/@codemirror/language/v/6.13.1) | 6.13.1 | MIT | `b176a97483acf9db` |
| [@codemirror/legacy-modes](https://www.npmjs.com/package/@codemirror/legacy-modes/v/6.5.5) | 6.5.5 | MIT | `b176a97483acf9db` |
| [@codemirror/lint](https://www.npmjs.com/package/@codemirror/lint/v/6.9.7) | 6.9.7 | MIT | `b176a97483acf9db` |
| [@codemirror/search](https://www.npmjs.com/package/@codemirror/search/v/6.7.2) | 6.7.2 | MIT | `b176a97483acf9db` |
| [@codemirror/state](https://www.npmjs.com/package/@codemirror/state/v/6.7.6) | 6.7.6 | MIT | `b176a97483acf9db` |
| [@codemirror/streamparser](https://www.npmjs.com/package/@codemirror/streamparser/v/6.0.0) | 6.0.0 | MIT | `b176a97483acf9db` |
| [@codemirror/theme-one-dark](https://www.npmjs.com/package/@codemirror/theme-one-dark/v/6.1.3) | 6.1.3 | MIT | `b176a97483acf9db` |
| [@codemirror/view](https://www.npmjs.com/package/@codemirror/view/v/6.43.15) | 6.43.15 | MIT | `b176a97483acf9db` |
| [@floating-ui/core](https://www.npmjs.com/package/@floating-ui/core/v/1.8.0) | 1.8.0 | MIT | `6c1117dc530c1ffc` |
| [@floating-ui/dom](https://www.npmjs.com/package/@floating-ui/dom/v/1.8.0) | 1.8.0 | MIT | `6c1117dc530c1ffc` |
| [@floating-ui/react-dom](https://www.npmjs.com/package/@floating-ui/react-dom/v/2.1.9) | 2.1.9 | MIT | `6c1117dc530c1ffc` |
| [@floating-ui/utils](https://www.npmjs.com/package/@floating-ui/utils/v/0.2.12) | 0.2.12 | MIT | `6c1117dc530c1ffc` |
| [@fontsource/ibm-plex-mono](https://www.npmjs.com/package/@fontsource/ibm-plex-mono/v/5.3.0) | 5.3.0 | OFL-1.1 | `7c08ae0a6363ca03` |
| [@fontsource/inter](https://www.npmjs.com/package/@fontsource/inter/v/5.3.0) | 5.3.0 | OFL-1.1 | `bfe1e5d7dd50372d` |
| [@fontsource/jetbrains-mono](https://www.npmjs.com/package/@fontsource/jetbrains-mono/v/5.3.0) | 5.3.0 | OFL-1.1 | `0eb004541463faa2` |
| [@lezer/common](https://www.npmjs.com/package/@lezer/common/v/1.5.5) | 1.5.5 | MIT | `86e8dc0ab734bc49` |
| [@lezer/css](https://www.npmjs.com/package/@lezer/css/v/1.3.9) | 1.3.9 | MIT | `86e8dc0ab734bc49` |
| [@lezer/highlight](https://www.npmjs.com/package/@lezer/highlight/v/1.2.5) | 1.2.5 | MIT | `86e8dc0ab734bc49` |
| [@lezer/html](https://www.npmjs.com/package/@lezer/html/v/1.3.13) | 1.3.13 | MIT | `86e8dc0ab734bc49` |
| [@lezer/javascript](https://www.npmjs.com/package/@lezer/javascript/v/1.5.6) | 1.5.6 | MIT | `86e8dc0ab734bc49` |
| [@lezer/json](https://www.npmjs.com/package/@lezer/json/v/1.0.3) | 1.0.3 | MIT | `7e744ae18ef84389` |
| [@lezer/lr](https://www.npmjs.com/package/@lezer/lr/v/1.4.12) | 1.4.12 | MIT | `86e8dc0ab734bc49` |
| [@lezer/python](https://www.npmjs.com/package/@lezer/python/v/1.1.19) | 1.1.19 | MIT | `fc70f93929c5a157` |
| [@marijn/find-cluster-break](https://www.npmjs.com/package/@marijn/find-cluster-break/v/1.0.4) | 1.0.4 | MIT | `081220319c27e924` |
| [@novnc/novnc](https://www.npmjs.com/package/@novnc/novnc/v/1.7.0) | 1.7.0 | MPL-2.0 | `360c54d2fd366359`, `771af7e6f8ad0c2e`, `b3aefd3f87fe6162`, `4b89d4518bd135ab`, `d13c47302fbb16a4`, `937ce376a86e899f` |
| [@radix-ui/number](https://www.npmjs.com/package/@radix-ui/number/v/1.1.3) | 1.1.3 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/primitive](https://www.npmjs.com/package/@radix-ui/primitive/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-accessible-icon](https://www.npmjs.com/package/@radix-ui/react-accessible-icon/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-accordion](https://www.npmjs.com/package/@radix-ui/react-accordion/v/1.3.1) | 1.3.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-alert-dialog](https://www.npmjs.com/package/@radix-ui/react-alert-dialog/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-arrow](https://www.npmjs.com/package/@radix-ui/react-arrow/v/1.1.17) | 1.1.17 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-aspect-ratio](https://www.npmjs.com/package/@radix-ui/react-aspect-ratio/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-avatar](https://www.npmjs.com/package/@radix-ui/react-avatar/v/1.3.1) | 1.3.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-checkbox](https://www.npmjs.com/package/@radix-ui/react-checkbox/v/1.4.1) | 1.4.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-collapsible](https://www.npmjs.com/package/@radix-ui/react-collapsible/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-collection](https://www.npmjs.com/package/@radix-ui/react-collection/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-compose-refs](https://www.npmjs.com/package/@radix-ui/react-compose-refs/v/1.1.5) | 1.1.5 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-context](https://www.npmjs.com/package/@radix-ui/react-context/v/1.3.0) | 1.3.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-context-menu](https://www.npmjs.com/package/@radix-ui/react-context-menu/v/2.4.1) | 2.4.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-dialog](https://www.npmjs.com/package/@radix-ui/react-dialog/v/1.3.1) | 1.3.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-direction](https://www.npmjs.com/package/@radix-ui/react-direction/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-dismissable-layer](https://www.npmjs.com/package/@radix-ui/react-dismissable-layer/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-dropdown-menu](https://www.npmjs.com/package/@radix-ui/react-dropdown-menu/v/2.2.1) | 2.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-focus-guards](https://www.npmjs.com/package/@radix-ui/react-focus-guards/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-focus-scope](https://www.npmjs.com/package/@radix-ui/react-focus-scope/v/1.3.1) | 1.3.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-form](https://www.npmjs.com/package/@radix-ui/react-form/v/0.3.0) | 0.3.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-hover-card](https://www.npmjs.com/package/@radix-ui/react-hover-card/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-id](https://www.npmjs.com/package/@radix-ui/react-id/v/1.1.4) | 1.1.4 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-label](https://www.npmjs.com/package/@radix-ui/react-label/v/2.1.17) | 2.1.17 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-menu](https://www.npmjs.com/package/@radix-ui/react-menu/v/2.2.1) | 2.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-menubar](https://www.npmjs.com/package/@radix-ui/react-menubar/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-navigation-menu](https://www.npmjs.com/package/@radix-ui/react-navigation-menu/v/1.4.1) | 1.4.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-one-time-password-field](https://www.npmjs.com/package/@radix-ui/react-one-time-password-field/v/0.2.1) | 0.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-password-toggle-field](https://www.npmjs.com/package/@radix-ui/react-password-toggle-field/v/0.2.1) | 0.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-popover](https://www.npmjs.com/package/@radix-ui/react-popover/v/1.3.1) | 1.3.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-popper](https://www.npmjs.com/package/@radix-ui/react-popper/v/1.4.0) | 1.4.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-portal](https://www.npmjs.com/package/@radix-ui/react-portal/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-presence](https://www.npmjs.com/package/@radix-ui/react-presence/v/1.1.11) | 1.1.11 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-primitive](https://www.npmjs.com/package/@radix-ui/react-primitive/v/2.2.0) | 2.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-progress](https://www.npmjs.com/package/@radix-ui/react-progress/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-radio-group](https://www.npmjs.com/package/@radix-ui/react-radio-group/v/1.5.1) | 1.5.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-roving-focus](https://www.npmjs.com/package/@radix-ui/react-roving-focus/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-scroll-area](https://www.npmjs.com/package/@radix-ui/react-scroll-area/v/1.4.0) | 1.4.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-select](https://www.npmjs.com/package/@radix-ui/react-select/v/2.4.1) | 2.4.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-separator](https://www.npmjs.com/package/@radix-ui/react-separator/v/1.2.0) | 1.2.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-slider](https://www.npmjs.com/package/@radix-ui/react-slider/v/1.6.1) | 1.6.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-slot](https://www.npmjs.com/package/@radix-ui/react-slot/v/1.5.0) | 1.5.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-switch](https://www.npmjs.com/package/@radix-ui/react-switch/v/1.4.1) | 1.4.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-tabs](https://www.npmjs.com/package/@radix-ui/react-tabs/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-toast](https://www.npmjs.com/package/@radix-ui/react-toast/v/1.3.1) | 1.3.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-toggle](https://www.npmjs.com/package/@radix-ui/react-toggle/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-toggle-group](https://www.npmjs.com/package/@radix-ui/react-toggle-group/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-toolbar](https://www.npmjs.com/package/@radix-ui/react-toolbar/v/1.2.1) | 1.2.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-tooltip](https://www.npmjs.com/package/@radix-ui/react-tooltip/v/1.4.1) | 1.4.1 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-callback-ref](https://www.npmjs.com/package/@radix-ui/react-use-callback-ref/v/1.1.5) | 1.1.5 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-controllable-state](https://www.npmjs.com/package/@radix-ui/react-use-controllable-state/v/1.3.0) | 1.3.0 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-effect-event](https://www.npmjs.com/package/@radix-ui/react-use-effect-event/v/0.0.5) | 0.0.5 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-escape-keydown](https://www.npmjs.com/package/@radix-ui/react-use-escape-keydown/v/1.1.6) | 1.1.6 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-is-hydrated](https://www.npmjs.com/package/@radix-ui/react-use-is-hydrated/v/0.1.3) | 0.1.3 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-layout-effect](https://www.npmjs.com/package/@radix-ui/react-use-layout-effect/v/1.1.4) | 1.1.4 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-previous](https://www.npmjs.com/package/@radix-ui/react-use-previous/v/1.1.4) | 1.1.4 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-rect](https://www.npmjs.com/package/@radix-ui/react-use-rect/v/1.1.4) | 1.1.4 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-use-size](https://www.npmjs.com/package/@radix-ui/react-use-size/v/1.1.5) | 1.1.5 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/react-visually-hidden](https://www.npmjs.com/package/@radix-ui/react-visually-hidden/v/1.2.13) | 1.2.13 | MIT | `74144f6a3a6cb515` |
| [@radix-ui/rect](https://www.npmjs.com/package/@radix-ui/rect/v/1.1.3) | 1.1.3 | MIT | `74144f6a3a6cb515` |
| [@tanstack/react-virtual](https://www.npmjs.com/package/@tanstack/react-virtual/v/3.14.32) | 3.14.32 | MIT | `277d2a8e459713d6` |
| [@tanstack/virtual-core](https://www.npmjs.com/package/@tanstack/virtual-core/v/3.19.17) | 3.19.17 | MIT | `277d2a8e459713d6` |
| [@tauri-apps/api](https://www.npmjs.com/package/@tauri-apps/api/v/2.12.4) | 2.12.4 | Apache-2.0 OR MIT | `4bf96504d6e83ce5`, `89ff9689dcf9dd53`, `7c667b0cf9860e6a` |
| [@tauri-apps/plugin-dialog](https://www.npmjs.com/package/@tauri-apps/plugin-dialog/v/2.8.4) | 2.8.4 | MIT OR Apache-2.0 | `eb8a6c84630461b3` |
| [@types/react](https://www.npmjs.com/package/@types/react/v/19.3.0) | 19.3.0 | MIT | `ff82c90f84945c60` |
| [@types/react-dom](https://www.npmjs.com/package/@types/react-dom/v/19.3.0) | 19.3.0 | MIT | `ff82c90f84945c60` |
| [@uiw/codemirror-extensions-basic-setup](https://www.npmjs.com/package/@uiw/codemirror-extensions-basic-setup/v/4.25.12) | 4.25.12 | MIT | `7098bc2a303d1786` · [upstream](https://raw.githubusercontent.com/uiwjs/react-codemirror/1e2e11f865860c6bd5029d71a2a09bd894ed5bad/LICENSE) |
| [@uiw/react-codemirror](https://www.npmjs.com/package/@uiw/react-codemirror/v/4.25.12) | 4.25.12 | MIT | `7098bc2a303d1786` · [upstream](https://raw.githubusercontent.com/uiwjs/react-codemirror/1e2e11f865860c6bd5029d71a2a09bd894ed5bad/LICENSE) |
| [@xterm/addon-fit](https://www.npmjs.com/package/@xterm/addon-fit/v/0.10.0) | 0.10.0 | MIT | `c434897a5a6c56ce` |
| [@xterm/addon-search](https://www.npmjs.com/package/@xterm/addon-search/v/0.15.0) | 0.15.0 | MIT | `8d1456802c2f26c6` |
| [@xterm/addon-unicode11](https://www.npmjs.com/package/@xterm/addon-unicode11/v/0.8.0) | 0.8.0 | MIT | `c434897a5a6c56ce` |
| [@xterm/addon-web-links](https://www.npmjs.com/package/@xterm/addon-web-links/v/0.11.0) | 0.11.0 | MIT | `8d1456802c2f26c6` |
| [@xterm/addon-webgl](https://www.npmjs.com/package/@xterm/addon-webgl/v/0.18.0) | 0.18.0 | MIT | `a7d060970f95e230` |
| [@xterm/xterm](https://www.npmjs.com/package/@xterm/xterm/v/5.5.0) | 5.5.0 | MIT | `3474bccef5e42b23` |
| [argparse](https://www.npmjs.com/package/argparse/v/2.0.1) | 2.0.1 | Python-2.0 | `8cb1adb54549bbff` |
| [aria-hidden](https://www.npmjs.com/package/aria-hidden/v/1.2.6) | 1.2.6 | MIT | `07dfb46d2e36d998` |
| [class-variance-authority](https://www.npmjs.com/package/class-variance-authority/v/0.7.1) | 0.7.1 | Apache-2.0 | `be61dfc96bbff04f` |
| [clsx](https://www.npmjs.com/package/clsx/v/2.1.1) | 2.1.1 | MIT | `3d5b63706380c8c7` |
| [codemirror](https://www.npmjs.com/package/codemirror/v/6.0.2) | 6.0.2 | MIT | `b176a97483acf9db` |
| [commander](https://www.npmjs.com/package/commander/v/2.20.3) | 2.20.3 | MIT | `4cc9c2af4eb0056c` |
| [crelt](https://www.npmjs.com/package/crelt/v/1.0.7) | 1.0.7 | MIT | `1f7269cdcd8d4d30` |
| [csstype](https://www.npmjs.com/package/csstype/v/3.2.3) | 3.2.3 | MIT | `6a972b33787e1430` |
| [detect-node-es](https://www.npmjs.com/package/detect-node-es/v/1.1.0) | 1.1.0 | MIT | `5dd2a43c0ed685c4` |
| [discontinuous-range](https://www.npmjs.com/package/discontinuous-range/v/1.0.0) | 1.0.0 | MIT | `9982be17990cbfde` |
| [get-nonce](https://www.npmjs.com/package/get-nonce/v/1.0.1) | 1.0.1 | MIT | `a05c505267a8736e` |
| [lucide-react](https://www.npmjs.com/package/lucide-react/v/0.468.0) | 0.468.0 | ISC | `092a9de2ea14bced` |
| [moo](https://www.npmjs.com/package/moo/v/0.5.3) | 0.5.3 | BSD-3-Clause | `8cd3185c1e50e805` |
| [nearley](https://www.npmjs.com/package/nearley/v/2.20.1) | 2.20.1 | MIT | `49108355f6059c3e` |
| [radix-ui](https://www.npmjs.com/package/radix-ui/v/1.8.1) | 1.8.1 | MIT | `74144f6a3a6cb515` |
| [railroad-diagrams](https://www.npmjs.com/package/railroad-diagrams/v/1.0.0) | 1.0.0 | CC0-1.0 | `6d489af6292662d9` · [upstream](https://raw.githubusercontent.com/spdx/license-list-data/bea3336f41f566f06872536a08004a7b661572c7/text/CC0-1.0.txt) |
| [randexp](https://www.npmjs.com/package/randexp/v/0.4.6) | 0.4.6 | MIT | `16d617136dff3762` |
| [react](https://www.npmjs.com/package/react/v/19.3.1) | 19.3.1 | MIT | `cf9b17822d1fcd4f` |
| [react-dom](https://www.npmjs.com/package/react-dom/v/19.3.1) | 19.3.1 | MIT | `cf9b17822d1fcd4f` |
| [react-remove-scroll](https://www.npmjs.com/package/react-remove-scroll/v/2.7.2) | 2.7.2 | MIT | `07dfb46d2e36d998` |
| [react-remove-scroll-bar](https://www.npmjs.com/package/react-remove-scroll-bar/v/2.3.8) | 2.3.8 | MIT | `ceedc02ca6ecc228` · [upstream](https://raw.githubusercontent.com/theKashey/react-remove-scroll-bar/7301c160fda44cb8cf2b9fdfde61efad35736196/LICENSE) |
| [react-style-singleton](https://www.npmjs.com/package/react-style-singleton/v/2.2.3) | 2.2.3 | MIT | `07dfb46d2e36d998` |
| [ret](https://www.npmjs.com/package/ret/v/0.1.15) | 0.1.15 | MIT | `16d617136dff3762` |
| [scheduler](https://www.npmjs.com/package/scheduler/v/0.28.0) | 0.28.0 | MIT | `cf9b17822d1fcd4f` |
| [sql-formatter](https://www.npmjs.com/package/sql-formatter/v/15.10.0) | 15.10.0 | MIT | `a3946c4315c6e5b2` |
| [style-mod](https://www.npmjs.com/package/style-mod/v/4.1.4) | 4.1.4 | MIT | `fb5c40459b92238a` |
| [tailwind-merge](https://www.npmjs.com/package/tailwind-merge/v/3.7.0) | 3.7.0 | MIT | `b25c1d68b3530dcc` |
| [tslib](https://www.npmjs.com/package/tslib/v/2.9.1) | 2.9.1 | 0BSD | `0e8d2550baea17eb` |
| [use-callback-ref](https://www.npmjs.com/package/use-callback-ref/v/1.3.3) | 1.3.3 | MIT | `07dfb46d2e36d998` |
| [use-sidecar](https://www.npmjs.com/package/use-sidecar/v/1.1.3) | 1.1.3 | MIT | `07dfb46d2e36d998` |
| [w3c-keyname](https://www.npmjs.com/package/w3c-keyname/v/2.2.8) | 2.2.8 | MIT | `4c54c0a6cedf9284` |
