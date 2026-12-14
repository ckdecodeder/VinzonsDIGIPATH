param(
  [string]$ShortcutName = "DigiPath Classic Switch"
)

$ErrorActionPreference = "Stop"
$DesktopDir = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopDir "$ShortcutName.lnk"

$BuiltExe = Join-Path $PSScriptRoot "dist\win-unpacked\DigiPath Classic Switch.exe"
$ElectronExe = Join-Path $PSScriptRoot "node_modules\electron\dist\electron.exe"

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)

if (Test-Path $BuiltExe) {
  $Shortcut.TargetPath = $BuiltExe
  $Shortcut.WorkingDirectory = Split-Path $BuiltExe -Parent
  $Shortcut.IconLocation = "$BuiltExe,0"
} elseif (Test-Path $ElectronExe) {
  $Shortcut.TargetPath = $ElectronExe
  $Shortcut.Arguments = "`"$PSScriptRoot`""
  $Shortcut.WorkingDirectory = $PSScriptRoot
} else {
  throw "Neither built executable ($BuiltExe) nor Electron binary ($ElectronExe) was found. Run 'npm --prefix desktop install' first."
}

$Shortcut.Description = "Start and stop VinzonsDIGIPATH backend (port 5000) with automatic public port forwarding"
$Shortcut.Save()

Write-Output "Created Desktop shortcut: $ShortcutPath"
