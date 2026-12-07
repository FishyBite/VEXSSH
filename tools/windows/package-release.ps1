[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Tag,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$InnoCompiler,
    [string]$WebViewBootstrapper,
    [string]$ExistingBinary,
    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'
$version = $Tag -creplace '^v', ''
if ($Tag -cnotmatch '^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.[1-9]\d*)?$') {
    throw 'Use a version tag such as v1.3.0 or v1.3.0-rc.1.'
}

$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
if (Test-Path -LiteralPath $output) { throw 'Choose a new output directory for the release assets.' }

function Assert-MicrosoftBootstrapper([string]$Path) {
    $signature = Get-AuthenticodeSignature -FilePath $Path
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo('SimpleName', $false) -cne 'Microsoft Corporation') {
        throw 'The WebView2 bootstrapper must have a valid Microsoft Corporation signature.'
    }
}

function Get-InnoCompiler([string]$Directory) {
    $installer = Join-Path $Directory 'innosetup-7.1.1-x64.exe'
    $expected = '8a5a6711c3766a6e5fb74f280ba0e3551e719ce94538d901fdbd1f8f9920b3f0'
    Invoke-WebRequest -Uri 'https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-7.1.1-x64.exe' -OutFile $installer -TimeoutSec 120
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash -ne $expected) {
        throw 'The Inno Setup download does not match the pinned SHA-256.'
    }
    $process = Start-Process -FilePath $installer -ArgumentList ('/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR="{0}"' -f $Directory) -WindowStyle Hidden -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw "Inno Setup installation exited with code $($process.ExitCode)." }
    return Join-Path $Directory 'ISCC.exe'
}

function Assert-Version([string]$Actual, [string]$Source) {
    if ($Actual -cne $version) { throw "Tag $Tag does not match version '$Actual' in $Source." }
}

Push-Location $repo
try {
    Assert-Version (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version 'package.json'
    $npmLock = Get-Content -Raw -LiteralPath 'package-lock.json' | ConvertFrom-Json -AsHashtable
    Assert-Version $npmLock.version 'package-lock.json'
    Assert-Version $npmLock.packages[''].version 'package-lock.json (root package)'
    Assert-Version (Get-Content -Raw -LiteralPath 'src-tauri/tauri.conf.json' | ConvertFrom-Json).version 'tauri.conf.json'
    $metadata = cargo +1.99.1 metadata --manifest-path src-tauri/Cargo.toml --locked --no-deps --format-version 1
    if ($LASTEXITCODE -ne 0) { throw 'Could not read locked Cargo manifest metadata.' }
    $cargo = $metadata | ConvertFrom-Json
    Assert-Version ($cargo.packages | Where-Object name -eq 'vexssh').version 'Cargo.toml'
    $lockVersion = [regex]::Match((Get-Content -Raw -LiteralPath 'src-tauri/Cargo.lock'), '(?m)^name = "vexssh"\r?\nversion = "([^"]+)"\r?$')
    Assert-Version $lockVersion.Groups[1].Value 'Cargo.lock'
    if ($ValidateOnly) {
        Write-Host "All manifest and lockfile versions match $Tag."
        return
    }

    if (-not $ExistingBinary) {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'The frontend build failed.' }
        cargo +1.99.1 build --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --release --locked --features tauri/custom-protocol
        if ($LASTEXITCODE -ne 0) { throw 'The Windows release build failed.' }
        $ExistingBinary = Join-Path $cargo.target_directory 'x86_64-pc-windows-msvc/release/vexssh.exe'
    }
    $program = Get-Item -LiteralPath $ExistingBinary
    Assert-Version $program.VersionInfo.ProductVersion 'application executable'
    $temp = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('vexssh-tools-' + [guid]::NewGuid().ToString('N')))).FullName
    if (-not $InnoCompiler) { $InnoCompiler = Get-InnoCompiler $temp }
    $InnoCompiler = (Resolve-Path -LiteralPath $InnoCompiler).Path
    if (-not $WebViewBootstrapper) {
        $WebViewBootstrapper = Join-Path $temp 'MicrosoftEdgeWebView2Setup.exe'
        Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $WebViewBootstrapper -TimeoutSec 120
    }
    $WebViewBootstrapper = (Resolve-Path -LiteralPath $WebViewBootstrapper).Path
    Assert-MicrosoftBootstrapper $WebViewBootstrapper

    # Signing integration point. A future provider must sign the portable first and
    # configure Inno SignedRelease to sign the installer/uninstaller before hashing.
    $stage = (New-Item -ItemType Directory -Path $output).FullName
    $baseName = "VEXSSH-$version-Windows-x64"
    $portable = Join-Path $stage "$baseName-Portable.exe"
    $installer = Join-Path $stage "$baseName-Online-Setup.exe"
    Copy-Item -LiteralPath $program.FullName -Destination $portable
    & $InnoCompiler /Q "/O$stage" /DOnlineSetup=1 "/DAppBinary=$portable" "/DWebViewInstaller=$WebViewBootstrapper" tools/windows/setup.iss
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup compilation failed.' }
    # The Inno version resource right-pads its version text.
    Assert-Version (Get-Item -LiteralPath $installer).VersionInfo.ProductVersion.TrimEnd() 'Online Setup'
    $licenses = @('THIRD_PARTY_LICENSES.md', 'THIRD_PARTY_NOTICES.txt')
    Copy-Item -LiteralPath $licenses -Destination $stage
    $files = @($installer, $portable) + @($licenses | ForEach-Object { Join-Path $stage $_ })
    Get-FileHash -LiteralPath $files -Algorithm SHA256 | ForEach-Object {
        '{0}  {1}' -f $_.Hash.ToLowerInvariant(), (Split-Path -Leaf $_.Path)
    } | Set-Content -LiteralPath (Join-Path $stage 'SHA256SUMS.txt') -Encoding ascii
    Get-ChildItem -LiteralPath $stage -File | Select-Object Name, Length
} finally {
    Pop-Location
}
