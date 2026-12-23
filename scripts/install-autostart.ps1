# Starts the Aura Music server (hidden) every time you sign in to Windows, so the
# desktop icon always works. Run with -Remove to undo.
param([switch]$Remove, [switch]$Lan)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$link = Join-Path ([Environment]::GetFolderPath("Startup")) "Aura Music Server.lnk"

if ($Remove) {
    if (Test-Path $link) { Remove-Item $link }
    Write-Host "Aura Music will no longer start with Windows."
    return
}

$node = (Get-Command node).Source
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
# conhost --headless runs the command without showing a console window.
$shortcut.TargetPath = "$env:SystemRoot\System32\conhost.exe"
# -Lan also lets your phone in: on the Wi-Fi, and from anywhere through Tailscale.
$phones = if ($Lan) { " --lan" } else { "" }
$shortcut.Arguments = "--headless `"$node`" `"$root\scripts\app.mjs`" --no-build --no-open$phones"
$shortcut.WorkingDirectory = $root
$shortcut.Description = "Aura Music local server"
$shortcut.Save()

Write-Host "Done. Aura Music now starts with Windows."
if ($Lan) { Write-Host "Phones can use it too, with the link shown under Library." }
Write-Host "Shortcut: $link"
