# Updates Class Feedback Follow-up in this folder to the latest version on GitHub (the main branch).
# Started by double-clicking "Update Class Feedback Follow-up.cmd" in the extension's folder; afterwards,
# click Reload in the extension. Your settings and sign-ins are kept by Chrome, not in this folder.
#
# Files are downloaded by PowerShell, not the browser, so Windows doesn't treat them as browser
# downloads (that's what made Windows Defender quarantine a file when the extension wrote them itself).
param([switch]$NoPause)
$ErrorActionPreference = 'Stop'
$repo = 'NP-Team-B2C/Class-Feedback-Follow-up'
$branch = 'main'
$folder = Split-Path -Parent $PSScriptRoot   # this script is in tools\, inside the extension's folder

function Read-Manifest([string]$dir) {
    try { return Get-Content -Raw -Path (Join-Path $dir 'manifest.json') | ConvertFrom-Json } catch { return $null }
}
function Stop-Here([string]$message) {
    Write-Host ''
    Write-Host $message -ForegroundColor Red
    if (-not $NoPause) { [void](Read-Host 'Press Enter to close') }
    exit 1
}

Write-Host 'Class Feedback Follow-up: updating from GitHub' -ForegroundColor Cyan
Write-Host "Folder: $folder"
$old = Read-Manifest $folder
if (-not $old -or -not $old.key) { Stop-Here "There's no extension manifest in $folder. Keep this file inside the extension's folder." }

$tmp = Join-Path $env:TEMP ('cff-update-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    if ((Test-Path (Join-Path $folder '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
        # A git copy: pull, so git stays in step with the files
        Write-Host 'This is a git copy: running git pull'
        & git -C $folder pull --ff-only
        if ($LASTEXITCODE -ne 0) { Stop-Here 'git pull did not finish (see above). Nothing else was changed.' }
    } else {
        Write-Host 'Downloading the latest version'
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        $zip = Join-Path $tmp 'latest.zip'
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/$repo/archive/refs/heads/$branch.zip" -OutFile $zip
        Expand-Archive -Path $zip -DestinationPath (Join-Path $tmp 'new')
        $src = Get-ChildItem -Directory -Path (Join-Path $tmp 'new') | Select-Object -First 1
        $new = if ($src) { Read-Manifest $src.FullName } else { $null }
        if (-not $new) { Stop-Here "The download isn't the extension (no manifest.json). Nothing was changed." }
        if ($new.key -ne $old.key) { Stop-Here 'The download is a different extension (its key differs). Nothing was changed.' }

        # A copy of what's here, put back if copying the new files fails halfway
        $backup = Join-Path $tmp 'backup'
        $null = & robocopy $folder $backup /E /XD .git /NFL /NDL /NJH /NJS /NP
        if ($LASTEXITCODE -ge 8) { Stop-Here "Couldn't make a backup of the current files first. Nothing was changed." }
        Write-Host "Copying version $($new.version) into the folder"
        $null = & robocopy $src.FullName $folder /E /NFL /NDL /NJH /NJS /NP
        if ($LASTEXITCODE -ge 8) {
            $null = & robocopy $backup $folder /E /NFL /NDL /NJH /NJS /NP
            Stop-Here 'Copying the new files failed, so the old ones were put back. Try again, or ask whoever shared the extension.'
        }
    }
    $now = Read-Manifest $folder
    Write-Host ''
    if ($now.version -eq $old.version) {
        Write-Host "Already up to date: version $($now.version)." -ForegroundColor Green
    } else {
        Write-Host "Done: updated from $($old.version) to $($now.version)." -ForegroundColor Green
    }
    Write-Host 'Now go back to Class Feedback Follow-up and click Reload (or click its reload icon on chrome://extensions).'
} catch {
    Stop-Here "The update stopped: $($_.Exception.Message)"
} finally {
    Remove-Item -Recurse -Force -Path $tmp -ErrorAction SilentlyContinue
}
if (-not $NoPause) { [void](Read-Host 'Press Enter to close') }
