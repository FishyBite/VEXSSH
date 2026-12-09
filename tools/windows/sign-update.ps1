[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Tag,
    [Parameter(Mandatory)][string]$ArtifactDirectory,
    [string]$PrivateKey
)

$ErrorActionPreference = 'Stop'
if ($Tag -cnotmatch '^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$') {
    throw 'A stable version tag is required to sign an update.'
}
$prefix = "VEXSSH-$($Tag.Substring(1))-Windows-x64"
$portable = Join-Path $ArtifactDirectory "$prefix-Portable.exe"
$archive = Join-Path $ArtifactDirectory "$prefix-Update.zip"
$checksums = Join-Path $ArtifactDirectory 'SHA256SUMS.txt'
$previous = @(Get-Content -LiteralPath $checksums | Where-Object { !$_.EndsWith("  $prefix-Update.zip") })
$arguments = @('--tag', $Tag, '--binary', $portable, '--output', $archive)
if ($PrivateKey) { $arguments += '--private-key', $PrivateKey }
python (Join-Path $PSScriptRoot '../build_update_package.py') @arguments
if ($LASTEXITCODE -ne 0) { throw 'Signing or verification of the update ZIP failed.' }
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
@($previous; "$hash  $prefix-Update.zip") | Set-Content -LiteralPath $checksums -Encoding ascii
