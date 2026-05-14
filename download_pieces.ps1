# Скачивает 12 SVG-файлов шахматных фигур (набор Cburnett) с Wikimedia Commons.
# Лицензия исходных файлов: CC BY-SA 3.0 / GFDL. Автор: en:User:Cburnett.
# Запуск:
#   powershell -ExecutionPolicy Bypass -File .\download_pieces.ps1

$ErrorActionPreference = 'Stop'

$baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$dest = Join-Path $baseDir 'assets\pieces'
if (-not (Test-Path $dest)) {
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
}

$pieces = @(
    @{ Name = 'wK.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/4/42/Chess_klt45.svg' },
    @{ Name = 'wQ.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/1/15/Chess_qlt45.svg' },
    @{ Name = 'wR.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/7/72/Chess_rlt45.svg' },
    @{ Name = 'wB.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/b/b1/Chess_blt45.svg' },
    @{ Name = 'wN.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/7/70/Chess_nlt45.svg' },
    @{ Name = 'wP.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/4/45/Chess_plt45.svg' },
    @{ Name = 'bK.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/f/f0/Chess_kdt45.svg' },
    @{ Name = 'bQ.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/4/47/Chess_qdt45.svg' },
    @{ Name = 'bR.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/f/ff/Chess_rdt45.svg' },
    @{ Name = 'bB.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/9/98/Chess_bdt45.svg' },
    @{ Name = 'bN.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Chess_ndt45.svg' },
    @{ Name = 'bP.svg'; Url = 'https://upload.wikimedia.org/wikipedia/commons/c/c7/Chess_pdt45.svg' }
)

$ua = 'ChessGameDownloader/1.0 (offline study project)'

foreach ($p in $pieces) {
    $out = Join-Path $dest $p.Name
    if ((Test-Path $out) -and ((Get-Item $out).Length -gt 0)) {
        Write-Host ("skip {0} (already exists)" -f $p.Name)
        continue
    }
    Write-Host ("download {0}" -f $p.Name)
    Invoke-WebRequest -Uri $p.Url -OutFile $out -UseBasicParsing -UserAgent $ua
}

Write-Host ""
Write-Host "Done. Files in: $dest"
Get-ChildItem $dest | Format-Table Name, Length -AutoSize
