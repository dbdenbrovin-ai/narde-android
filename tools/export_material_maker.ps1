# Экспорт PBR-текстур из Material Maker 1.8 через командную строку.
# Запуск:  powershell -ExecutionPolicy Bypass -File tools/export_material_maker.ps1
# (нужен установленный Material Maker 1.8; путь можно переопределить переменной MM_DIR)
param(
  [string]$MM = $(if ($env:MM_DIR) { $env:MM_DIR } else { 'C:\Users\brovd\Downloads\material_maker_1_8_windows\material_maker_1_8_windows' })
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'tools\material_maker_export'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$exe = Join-Path $MM 'material_maker.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw "Material Maker не найден: $exe" }

# В Material Maker 1.8 команда экспорта выглядит так (target — в нижнем регистре):
#   material_maker.exe --no-splash --export-material -o <dir> --output-file %a_%n --target godot <file.ptex>
# Часть примеров из examples/ в этой сборке падает на GPU-экспорте; floor1, rusted_metal и paper
# экспортируются стабильно и используются в игре (плитка пола, патина металла, бумага).
foreach ($name in @('floor1', 'rusted_metal', 'paper')) {
  $src = Join-Path $MM "examples\$name.ptex"
  $args = @('--no-splash', '--export-material', '-o', "`"$out`"", '--output-file', '"%a_%n"', '--target', 'godot', "`"$src`"")
  $p = Start-Process -FilePath $exe -ArgumentList $args -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(30000)) { $p.Kill(); Write-Warning "Таймаут экспорта $name" }
  Write-Host "$name -> exit $($p.ExitCode)"
}

# HDRI-окружения из Material Maker: фотостудия (для мягких отражений) и лес (резерв).
$envDir = Join-Path $out 'hdri'
New-Item -ItemType Directory -Force -Path $envDir | Out-Null
Copy-Item -LiteralPath (Join-Path $MM 'environments\hdris\photo_studio_01_1k.hdr') -Destination (Join-Path $envDir 'photo_studio_01_1k.hdr') -Force
Copy-Item -LiteralPath (Join-Path $MM 'environments\hdris\epping_forest_01_1k.hdr') -Destination (Join-Path $envDir 'epping_forest_01_1k.hdr') -Force
Write-Host "Готово: $out"
