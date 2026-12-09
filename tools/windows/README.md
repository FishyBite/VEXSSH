# Building and signing a Windows release

## GitHub Actions

Branch pushes and pull requests run frontend lint, type-check, build and tests, Rust formatting, Clippy and tests, Go tests, and the Python test suite. The RustSec and npm audit reports are non-blocking. CI uses Rust 1.99.1 with Node.js 24, Go 1.26 and the Windows Server 2025 runner.

Push a protected version tag when it matches the npm, Cargo and Tauri versions and their lockfiles. The tag workflow reruns CI, builds the Windows x64 Online Setup and Portable executables, and publishes them with license notices and `SHA256SUMS.txt`. Stable releases also include an Ed25519-signed update ZIP for **Settings > Updates**. The publisher verifies the signature with the app's embedded public key, compares the ZIP payload with the Portable download, and checks every digest before publishing. A tag such as `v1.3.2-rc.1` creates a prerelease with Setup and Portable. Stable releases are marked Latest.

Configure the GitHub Actions secret `VEXSSH_UPDATE_SIGNING_KEY_B64` with the base64 encoding of the existing 32-byte updater signing key. Previously installed clients trust the corresponding public key in `src-tauri/src/updates.rs`. Only the stable ZIP signing step receives this secret. Keep the key file outside the checkout. A missing or mismatched key stops the stable release before upload.

Build locally from an x64 Developer PowerShell after installing the prerequisites from [the project README](../../README.md#build-from-source) and Rust 1.99.1. Pass a fresh output directory outside the checkout.

```powershell
rustup toolchain install 1.99.1-x86_64-pc-windows-msvc --profile minimal
./tools/windows/package-release.ps1 -Tag v1.3.1 -OutputDirectory "$env:TEMP/vexssh-1.3.1"
python -m pip install -r tools/update-requirements.txt
./tools/windows/sign-update.ps1 -Tag v1.3.1 -ArtifactDirectory "$env:TEMP/vexssh-1.3.1" -PrivateKey "D:/release-keys/updater.raw"
./tools/windows/publish-release.ps1 -Tag v1.3.1 -Commit (git rev-parse HEAD) -ArtifactDirectory "$env:TEMP/vexssh-1.3.1" -ValidateOnly
```

The packaging command builds and stages the package without publishing. For installer testing, `-ExistingBinary` can package an existing executable whose version matches the manifests. GitHub Actions always builds from the tag. `-ValidateOnly` on the packaging script checks version alignment alone. `-ValidateOnly` on the publishing script checks all staged digests locally. The build verifies the pinned Inno Setup installer and Microsoft's WebView2 bootstrapper before using them.

## Publisher signing

GitHub Actions currently produces unsigned VEXSSH binaries. GitHub Actions publishes with the built-in `GITHUB_TOKEN`. The Ed25519 signature authenticates the in-app update package. Windows evaluates Authenticode separately for the .exe downloads. To enable signing, choose a trusted publisher certificate or signing service. Store its private key, access token or cloud credentials in a protected GitHub release environment using the names required by that provider. Configure the certificate identifier and timestamp URL as environment variables or secrets according to the provider. Approval and signature verification belong before upload. Use the order below to sign the application, installer and uninstaller before generating SHA-256 digests.

Run this from the release checkout after building the Windows executable. Put the Windows SDK's `signtool.exe` and Inno Setup 7's `ISCC.exe` on the signing machine's PATH. Use a publisher code-signing certificate trusted by the target Windows machines, with its private key available through the current user's Personal certificate store or its hardware provider. [Microsoft SignTool reference](https://learn.microsoft.com/en-us/windows/win32/seccrypto/signtool)

Set these environment variables in the release shell.

| Variable | Value |
| --- | --- |
| `VEXSSH_SIGNING_THUMBPRINT` | Publisher certificate's 40-digit hexadecimal thumbprint. This identifies the certificate. SHA-256 is used to sign the files. |
| `VEXSSH_TIMESTAMP_URL` | RFC 3161 timestamp URL supplied by the signing provider. |
| `VEXSSH_WEBVIEW_BOOTSTRAPPER` | Full path to Microsoft's signed Evergreen WebView2 bootstrapper. |

This PowerShell example produces a portable executable and the online installer in a fresh staging directory. A failed signing, timestamp or trust check stops the build.

```powershell
$ErrorActionPreference = 'Stop'
$thumb = $env:VEXSSH_SIGNING_THUMBPRINT
$tsa = $env:VEXSSH_TIMESTAMP_URL
if ($thumb -notmatch '^[a-fA-F0-9]{40}$' -or !$tsa) { throw 'Set the signing thumbprint and timestamp URL.' }
$tool = (Get-Command signtool.exe -CommandType Application).Source
$compiler = (Get-Command ISCC.exe -CommandType Application).Source
$runtime = (Resolve-Path -LiteralPath $env:VEXSSH_WEBVIEW_BOOTSTRAPPER).Path
$binary = Get-Item -LiteralPath 'src-tauri/target/release/vexssh.exe'
$version = $binary.VersionInfo.ProductVersion
$stage = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("vexssh-signed-" + [guid]::NewGuid()))).FullName
$portable = Join-Path $stage "VEXSSH-$version-Windows-x64-Portable.exe"
$setup = Join-Path $stage "VEXSSH-$version-Windows-x64-Online-Setup.exe"

function Test-PublisherSignature($file) {
    & $tool verify /pa /all /tw $file
    if ($LASTEXITCODE -ne 0) { throw "Signature or timestamp check failed for $file" }
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $thumb) {
        throw "Unexpected publisher on $file"
    }
}

Copy-Item -LiteralPath $binary.FullName -Destination $portable
& $tool sign /s My /sha1 $thumb /fd SHA256 /tr $tsa /td SHA256 $portable
if ($LASTEXITCODE -ne 0) { throw 'Portable signing failed.' }
Test-PublisherSignature $portable

$signer = '/SVexsshPublisher=$q{0}$q sign /s My /sha1 {1} /fd SHA256 /tr $q{2}$q /td SHA256 $f' -f $tool, $thumb, $tsa
& $compiler $signer "/O$stage" /DSignedRelease=1 /DOnlineSetup=1 "/DAppBinary=$portable" "/DWebViewInstaller=$runtime" tools/windows/setup.iss
if ($LASTEXITCODE -ne 0) { throw 'Signed installer build failed.' }
Test-PublisherSignature $setup
Get-FileHash -LiteralPath $portable, $setup -Algorithm SHA256
```

Inno uses the named signing tool for Setup and its uninstaller. Test the installer in a clean Windows account with its normal trust store. Run the same publisher and timestamp check on the installed app and `unins000.exe`. Confirm the installed app's SHA-256 matches the portable file, then publish the two verified files. [Inno Setup signing](https://jrsoftware.org/inno-setup/documentation/topic_setup_signtool.htm) · [Signed uninstaller](https://jrsoftware.org/inno-setup/documentation/topic_setup_signeduninstaller.htm)

## Release notes

For each new full release, leave **Set as latest release** enabled when publishing on GitHub. When publishing through the REST API, include `"prerelease": false` and `"make_latest": "true"` in the publish request. GitHub places that release at the top of the Releases page.

Start the GitHub release description with `## What's changed` and a short list of changes users will notice. Under `## Windows downloads`, link **Installer** and **Portable** directly to the Windows executables attached to that tag. The repository's download button opens GitHub Releases.

The **Update Windows downloads** workflow puts a version-sorted list in the first public release on GitHub. The tag workflow calls it directly after publishing. It also runs when a maintainer changes a release in GitHub or invokes it manually.
