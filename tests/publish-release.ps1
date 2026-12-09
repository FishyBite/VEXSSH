# Exercises the production script offline. Only the GitHub API and CLI calls are replaced.
$ErrorActionPreference = 'Stop'
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('vexssh release ' + [guid]::NewGuid())
$scriptDir = Join-Path $fixture 'tools/windows'
$null = New-Item -ItemType Directory -Path $scriptDir -Force
$publisher = Join-Path $scriptDir 'publish-release.ps1'
$builtCommit = 'abcd' * 10
$repository = 'example/vexssh-test'
$apiRoot = "https://api.github.com/repos/$repository"

function Assert($condition, [string]$message) {
    if (-not $condition) { throw $message }
}

function Invoke-WebRequest($Uri, $Headers, [switch]$SkipHttpErrorCheck, $TimeoutSec) {
    $status = 200
    switch -CaseSensitive ($Uri) {
        "$apiRoot/git/ref/tags/$testTag" { $data = @{ object = @{ type = 'commit'; sha = $builtCommit } } }
        "$apiRoot/releases/tags/$testTag" {
            if ($sim.release -and -not $sim.release.draft) { $data = $sim.release }
            else { $status = 404; $data = @{} }
        }
        "$apiRoot/releases?per_page=100" {
            $data = @(@{ id = 1; tag_name = 'v1.0.0'; draft = $false })
            if ($sim.release) { $data += $sim.release }
            $data += @{ id = 3; tag_name = 'v2.1.0'; draft = $true }
        }
        "$apiRoot/releases/2" { $data = $sim.release }
        default { throw "Unexpected API read: $Uri" }
    }
    @{ StatusCode = $status; Content = ConvertTo-Json -InputObject $data -Depth 5 }
}

function Invoke-RestMethod($Method, $Uri, $Headers, $ContentType, $Body) {
    Assert ($Method -eq 'Post' -and $Uri -ceq "$apiRoot/releases") "Unexpected API write: $Method $Uri"
    Assert (-not $sim.release) 'Attempted to recreate an existing release.'
    $draft = $Body | ConvertFrom-Json -AsHashtable
    Assert ($draft.draft -and $draft.tag_name -ceq $testTag -and !$draft.ContainsKey('target_commitish')) 'Draft must reference the verified existing tag.'
    Assert (($draft.prerelease -is [bool]) -and $draft.prerelease -eq $isCandidate) 'Incorrect draft prerelease marker.'
    Assert ($draft.body.Contains("Notes for $testTag.") -and $draft.body.Contains("releases/download/$testTag/")) 'Wrong release notes.'
    Assert ($draft.body.Contains("$prefix-Update.zip") -eq !$isCandidate) 'Incorrect update download link.'
    $sim.release = $draft
    $sim.release.id = 2
    $sim.release.assets = @()
    $sim.release
}

function gh {
    $global:LASTEXITCODE = 0
    Assert ($args[0] -ceq 'release' -and $args[2] -ceq $testTag) "Unexpected gh arguments: $args"
    switch ($args[1]) {
        'upload' {
            Assert ($sim.release.draft -and $args.Count -eq 4) 'Uploads must only add files to the target draft.'
            $path = Get-Item -LiteralPath $args[3]
            Assert ($path.DirectoryName -ceq $assetDirectory) 'Artifact file path was split or lost.'
            Assert ($path.Name -cnotin $sim.release.assets.name) 'Uploaded an existing asset again.'
            $digest = (Get-FileHash -LiteralPath $path.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($sim.corruptUpload) { $digest = '0' * 64 }
            $sim.release.assets += @{ name = $path.Name; digest = "sha256:$digest"; state = 'uploaded' }
            $sim.uploads++
        }
        'edit' {
            $flags = if ($isCandidate) { '--prerelease', '--latest=false' } else { '--prerelease=false', '--latest' }
            $expected = @('release', 'edit', $testTag, '--verify-tag', '--draft=false') + $flags
            Assert (($args -join '|') -ceq ($expected -join '|')) "Incorrect publish arguments: $args"
            Assert ($sim.release.draft -and $sim.release.assets.Count -eq $expectedAssets) 'Published before all assets were uploaded.'
            $sim.release.draft = $false
            $sim.edits++
        }
        'view' {
            # PowerShell parses a comma list as an array for functions, but passes it verbatim to native gh.
            Assert (-not $sim.release.draft -and $args[3] -ceq '--json' -and ($args[4] -join ',') -ceq 'url,isDraft,isPrerelease,assets') 'Published release was not confirmed.'
        }
        default { throw "Unexpected gh command: $args" }
    }
}

$oldRepository, $oldToken = $env:GH_REPO, $env:GH_TOKEN
try {
    $env:GH_REPO, $env:GH_TOKEN = $repository, 'offline-fixture'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../tools/windows/publish-release.ps1') -Destination $publisher
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../tools/build_update_package.py') -Destination (Join-Path $fixture 'tools')
    $tags = 'v2.0.0', 'v2.0.0-rc.1'
    $tags | ForEach-Object { "## [$($_.Substring(1))]`n`nNotes for $_.`n" } |
        Set-Content -LiteralPath (Join-Path $fixture 'CHANGELOG.md')
    foreach ($testTag in $tags) {
        $isCandidate = $testTag.Contains('-rc.')
        $assetDirectory = (New-Item -ItemType Directory -Path (Join-Path $fixture $testTag)).FullName
        $prefix = "VEXSSH-$($testTag.Substring(1))-Windows-x64"
        $files = @("$prefix-Online-Setup.exe", "$prefix-Portable.exe", 'THIRD_PARTY_LICENSES.md', 'THIRD_PARTY_NOTICES.txt')
        foreach ($file in $files) {
            $path = Join-Path $assetDirectory $file
            Set-Content -LiteralPath $path -Value "test asset: $file"
        }
        if (!$isCandidate) {
            python (Join-Path $PSScriptRoot 'make_update_fixture.py') $fixture $assetDirectory $testTag.Substring(1)
            if ($LASTEXITCODE) { throw 'Could not build the temporary signed update fixture.' }
            $files += "$prefix-Update.zip"
        }
        $expectedAssets = $files.Count + 1
        $manifest = foreach ($file in $files) {
            $path = Join-Path $assetDirectory $file
            "$((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant())  $file"
        }
        $manifest | Set-Content -LiteralPath (Join-Path $assetDirectory 'SHA256SUMS.txt')
        $parameters = @{ Tag = $testTag; Commit = $builtCommit; ArtifactDirectory = $assetDirectory }
        $sim = @{ release = $null; uploads = 0; edits = 0; corruptUpload = $false }
        if (!$isCandidate) {
            $archive = Join-Path $assetDirectory "$prefix-Update.zip"
            $archiveBytes = [IO.File]::ReadAllBytes($archive)
            [IO.File]::Delete($archive)
            $rejection = try { & $publisher @parameters 2>$null; $null } catch { $_.Exception.Message }
            Assert ($rejection -and !$sim.release) 'Stable release accepted a missing update ZIP.'
            [IO.File]::WriteAllBytes($archive, $archiveBytes)
            $trust = Join-Path $fixture 'src-tauri/src/updates.rs'
            $originalTrust = [IO.File]::ReadAllBytes($trust)
            $otherKey = [Convert]::ToBase64String([byte[]]::new(32))
            Set-Content -LiteralPath $trust -Value ('const PUBLIC_KEY: &str = "{0}";' -f $otherKey)
            $rejection = try { & $publisher @parameters 2>$null; $null } catch { $_.Exception.Message }
            Assert ($rejection -like '*verified update ZIP*' -and !$sim.release) 'Accepted a ZIP signed by an untrusted key.'
            [IO.File]::WriteAllBytes($trust, $originalTrust)
            $manifest | Where-Object { !$_.EndsWith("  $prefix-Update.zip") } |
                Set-Content -LiteralPath (Join-Path $assetDirectory 'SHA256SUMS.txt')
            $rejection = try { & $publisher @parameters 2>$null; $null } catch { $_.Exception.Message }
            Assert ($rejection -like '*checksum manifest*' -and !$sim.release) 'Stable release accepted an update missing from the checksum manifest.'
            $portable = Join-Path $assetDirectory "$prefix-Portable.exe"
            $portableBytes = [IO.File]::ReadAllBytes($portable)
            $other = $portableBytes.Clone()
            $other[-1] = 1
            [IO.File]::WriteAllBytes($portable, $other)
            $newHash = (Get-FileHash -LiteralPath $portable).Hash.ToLowerInvariant()
            @($manifest | Where-Object { !$_.EndsWith("  $prefix-Portable.exe") }; "$newHash  $prefix-Portable.exe") |
                Set-Content -LiteralPath (Join-Path $assetDirectory 'SHA256SUMS.txt') -Encoding ascii
            $rejection = try { & $publisher @parameters 2>$null; $null } catch { $_.Exception.Message }
            Assert ($rejection -like '*verified update ZIP*' -and !$sim.release) 'Accepted a portable that differed from its signed update.'
            [IO.File]::WriteAllBytes($portable, $portableBytes)
            $manifest | Set-Content -LiteralPath (Join-Path $assetDirectory 'SHA256SUMS.txt')
        }
        & $publisher @parameters
        Assert ($sim.uploads -eq $expectedAssets -and $sim.edits -eq 1) 'Fresh release was not fully published.'
        & $publisher @parameters
        Assert ($sim.uploads -eq $expectedAssets -and $sim.edits -eq 1) 'Rerunning a published release changed it.'

        $sim.release.draft = $true
        $sim.release.assets = @($sim.release.assets[0])
        $sim.corruptUpload = $true
        $rejection = try { & $publisher @parameters; $null } catch { $_.Exception.Message }
        Assert ($rejection -like '*differs from the local build*' -and $sim.release.draft -and $sim.edits -eq 1) 'Incorrectly accepted a mismatched uploaded digest.'
        $sim.release.assets = @($sim.release.assets[0])
        $sim.corruptUpload = $false
        $before = $sim.uploads
        & $publisher @parameters
        Assert ($sim.uploads -eq $before + $expectedAssets - 1 -and $sim.edits -eq 2) 'Did not resume the matching draft.'
    }
    Write-Host 'Stable and prerelease publication, draft recovery, digest verification and idempotence passed.'
} finally {
    $env:GH_REPO, $env:GH_TOKEN = $oldRepository, $oldToken
    $resolved = (Resolve-Path -LiteralPath $fixture).Path
    if ([IO.Path]::GetDirectoryName($resolved) -eq [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar) -and
        [IO.Path]::GetFileName($resolved) -match '^vexssh release [0-9a-f-]{36}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
