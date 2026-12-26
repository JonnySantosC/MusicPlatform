# Starts the Monkey Music server (hidden) every time you sign in to Windows, so the
# desktop icon always works. Run with -Remove to undo.
param([switch]$Remove, [switch]$Lan, [switch]$Private)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$startup = [Environment]::GetFolderPath("Startup")
$link = Join-Path $startup "Monkey Music Server.lnk"
# The shortcut from when the app was called Aura Music.
$old = Join-Path $startup "Aura Music Server.lnk"
if (Test-Path $old) { Remove-Item $old }

if ($Remove) {
    if (Test-Path $link) { Remove-Item $link }
    Write-Host "Monkey Music will no longer start with Windows."
    return
}

$found = Get-Command node -ErrorAction SilentlyContinue
if (-not $found) {
    Write-Host "Node.js was not found. Install it from https://nodejs.org, then run this again."
    # A window opened just for this would close before it could be read.
    if (-not $env:npm_lifecycle_event) { Read-Host "Press Enter to close" }
    exit 1
}
$node = $found.Source
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
# conhost --headless runs the command without showing a console window.
$shortcut.TargetPath = "$env:SystemRoot\System32\conhost.exe"
# -Lan also lets your phone in: on the Wi-Fi, and from anywhere through Tailscale.
# -Private lets it in through Tailscale's https address only.
$phones = if ($Private) { " --private" } elseif ($Lan) { " --lan" } else { "" }
$shortcut.Arguments = "--headless `"$node`" `"$root\scripts\app.mjs`" --no-build --no-open$phones"
$shortcut.WorkingDirectory = $root
$shortcut.Description = "Monkey Music local server"
$shortcut.Save()

Write-Host "Done. Monkey Music now starts with Windows."
if ($Lan -or $Private) { Write-Host "Phones can use it too, with the link shown under Library." }
Write-Host "Shortcut: $link"
