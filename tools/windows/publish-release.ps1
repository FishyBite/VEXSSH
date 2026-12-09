[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Tag,
    [Parameter(Mandatory)][string]$Commit,
    [Parameter(Mandatory)][string]$ArtifactDirectory,
    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'
if ($Tag -cnotmatch '^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.[1-9]\d*)?$' -or $Commit -cnotmatch '^[0-9a-f]{40}$') {
    throw 'Supply a valid release tag and built Git commit.'
}
if (-not $ValidateOnly -and ($env:GH_REPO -cnotmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' -or -not $env:GH_TOKEN)) {
    throw 'GH_REPO and GH_TOKEN are required.'
}

$api = "https://api.github.com/repos/$env:GH_REPO"
$headers = @{
    Authorization = "Bearer $env:GH_TOKEN"
    Accept = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
}
function Get-ReleaseJson([string]$Suffix, [switch]$AllowMissing) {
    $result = Invoke-WebRequest -Uri "$api/$Suffix" -Headers $headers -SkipHttpErrorCheck -TimeoutSec 30
    if ($AllowMissing -and $result.StatusCode -eq 404) { return $null }
    if ($result.StatusCode -ne 200) { throw "GitHub API did not return metadata (HTTP $($result.StatusCode))." }
    $data = $result.Content | ConvertFrom-Json
    foreach ($item in $data) { $item }
}

$version = $Tag.Substring(1)
$name = "VEXSSH-$version-Windows-x64"
$paths = @{
    "$name-Online-Setup.exe" = Join-Path $ArtifactDirectory "$name-Online-Setup.exe"
    "$name-Portable.exe" = Join-Path $ArtifactDirectory "$name-Portable.exe"
    'SHA256SUMS.txt' = Join-Path $ArtifactDirectory 'SHA256SUMS.txt'
    'THIRD_PARTY_LICENSES.md' = Join-Path $ArtifactDirectory 'THIRD_PARTY_LICENSES.md'
    'THIRD_PARTY_NOTICES.txt' = Join-Path $ArtifactDirectory 'THIRD_PARTY_NOTICES.txt'
}
$stable = !$version.Contains('-')
$updateLink = ''
if ($stable) {
    $updateName = "$name-Update.zip"
    $paths[$updateName] = Join-Path $ArtifactDirectory $updateName
    python (Join-Path $PSScriptRoot '../build_update_package.py') --verify-only --tag $Tag --binary $paths["$name-Portable.exe"] --output $paths[$updateName]
    if ($LASTEXITCODE -ne 0) { throw 'The stable release requires a verified update ZIP for this portable executable.' }
    $updateLink = "* [Signed update ZIP](https://github.com/$env:GH_REPO/releases/download/$Tag/$updateName) updates an existing VEXSSH installation from Settings > Updates."
}
$hashes = @{}
foreach ($file in $paths.Keys) {
    $hashes[$file] = (Get-FileHash -LiteralPath $paths[$file] -Algorithm SHA256).Hash.ToLowerInvariant()
}
$manifest = @(Get-Content -LiteralPath $paths['SHA256SUMS.txt'])
if ($manifest.Count -ne ($paths.Count - 1)) { throw 'The checksum manifest does not cover the expected assets.' }
foreach ($file in $paths.Keys | Where-Object { $_ -ne 'SHA256SUMS.txt' }) {
    if ("$($hashes[$file])  $file" -cnotin $manifest) { throw "Checksum mismatch for $file." }
}
if ($ValidateOnly) {
    Write-Host "Validated the Windows x64 release assets for $Tag."
    return
}

function Confirm-TagCommit {
    $ref = (Get-ReleaseJson "git/ref/tags/$Tag").object
    for ($depth = 0; $ref.type -eq 'tag' -and $depth -lt 8; $depth++) {
        $ref = (Get-ReleaseJson "git/tags/$($ref.sha)").object
    }
    if ($ref.type -ne 'commit' -or $ref.sha -cne $Commit) {
        throw 'The remote tag does not point to the built commit.'
    }
}

Confirm-TagCommit
$release = Get-ReleaseJson "releases/tags/$Tag" -AllowMissing
if ($null -eq $release) {
    $release = @(Get-ReleaseJson 'releases?per_page=100') | Where-Object tag_name -CEQ $Tag | Select-Object -First 1
}
if ($null -eq $release) {
    $changelog = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '../../CHANGELOG.md')
    $heading = '(?ms)^## \[' + [regex]::Escape($version) + '\][^\n]*\n(?<notes>.*?)(?=^## |^\[Unreleased\]:|\z)'
    $changes = [regex]::Match($changelog, $heading).Groups['notes'].Value.Trim()
    if (-not $changes) { throw "CHANGELOG.md has no release notes for $Tag." }
    $notes = @"
## What's changed

$changes

## Windows x64 downloads

* [Online Setup](https://github.com/$env:GH_REPO/releases/download/$Tag/$name-Online-Setup.exe) installs VEXSSH and downloads Microsoft WebView2 when required.
* [Portable](https://github.com/$env:GH_REPO/releases/download/$Tag/$name-Portable.exe) runs on a PC with WebView2 already installed.
$updateLink
* [SHA256SUMS.txt](https://github.com/$env:GH_REPO/releases/download/$Tag/SHA256SUMS.txt) lists the SHA-256 checksums. Both executables are unsigned.

See [CHANGELOG.md](https://github.com/$env:GH_REPO/blob/$Tag/CHANGELOG.md) for changes.
"@
    $draft = @{
        tag_name = $Tag
        target_commitish = $Commit
        name = "VEXSSH $version"
        body = $notes
        draft = $true
        prerelease = $version.Contains('-')
    }
    $release = Invoke-RestMethod -Method Post -Uri "$api/releases" -Headers $headers -ContentType 'application/json' -Body ($draft | ConvertTo-Json)
    if (-not $release.draft -or $release.tag_name -cne $Tag) { throw 'GitHub returned an unexpected release.' }
}

foreach ($file in $paths.Keys | Sort-Object) {
    $asset = $release.assets | Where-Object name -CEQ $file | Select-Object -First 1
    if (-not $asset) {
        if (-not $release.draft) { throw "Published release $Tag is missing $file. Review it manually." }
        gh release upload $Tag $paths[$file]
        if ($LASTEXITCODE -ne 0) { throw "Upload failed for $file." }
        $release = Get-ReleaseJson "releases/$($release.id)"
        $asset = $release.assets | Where-Object name -CEQ $file | Select-Object -First 1
    }
    if ($asset.state -ne 'uploaded' -or $asset.digest -cne "sha256:$($hashes[$file])") {
        throw "The existing GitHub asset $file differs from the local build. Review it manually."
    }
}

if ($release.draft) {
    Confirm-TagCommit
    [string[]]$flags = if ($version.Contains('-')) { '--prerelease', '--latest=false' } else { '--prerelease=false', '--latest' }
    gh release edit $Tag --verify-tag --draft=false @flags
    if ($LASTEXITCODE -ne 0) { throw 'GitHub could not publish the verified draft.' }
}
gh release view $Tag --json url,isDraft,isPrerelease,assets
if ($LASTEXITCODE -ne 0) { throw 'Could not confirm the published release.' }
