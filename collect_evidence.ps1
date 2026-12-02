# ControlPoint-AI evidence collector (read-only except `npm run build`).
# Run from the REPOSITORY ROOT in Windows PowerShell:
#   powershell -ExecutionPolicy Bypass -File .\collect_evidence.ps1
# Optional but recommended: start the backend first in another window so the live
# endpoints can be captured:
#   python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
# Output: evidence_report.txt in the current folder. Review it, then upload it.
# .env files, databases, images and archives are skipped; key-like values are redacted.

$ErrorActionPreference = "Continue"
$Root = (Get-Location).Path
$Out  = Join-Path $Root "evidence_report.txt"
Set-Content -Path $Out -Value ("ControlPoint-AI evidence report " + (Get-Date -Format s)) -Encoding utf8

function Redact([string]$t) {
    if ([string]::IsNullOrEmpty($t)) { return "" }
    $t = $t -replace 'cp_live_[A-Za-z0-9_\-]+', 'cp_live_<REDACTED>'
    $t = $t -replace '(?i)((secret|token|password|passwd|api[_-]?key)\s*[:=]\s*)["'']?[^\s"'',]+', '$1<REDACTED>'
    return $t
}
function Add-Text([string]$t) { Add-Content -Path $Out -Value (Redact $t) -Encoding utf8 }
function Section([string]$t)  { Add-Text ("`n==== " + $t + " ====") }
function Run([string]$label, [scriptblock]$sb) {
    Section $label
    try { Add-Text ((& $sb 2>&1 | Out-String)) } catch { Add-Text ("ERROR: " + $_) }
}

$skipDirs = '\\(\.venv|venv|node_modules|\.git|dist|build|__pycache__|\.pytest_cache)\\'
$skipExt  = '.db', '.sqlite', '.sqlite3', '.png', '.jpg', '.jpeg', '.pdf', '.zip', '.ico', '.woff', '.woff2'
$files = Get-ChildItem -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
    $_.FullName -notmatch $skipDirs -and
    ($skipExt -notcontains $_.Extension.ToLower()) -and
    (-not ($_.Name -like '.env*' -and $_.Name -ne '.env.example'))
}
function Rel($f) { return $f.FullName.Replace($Root, '.') }
function Rel($f) {
    if ($null -eq $f) { return '<unknown>' }

    $path = if ($f -is [string]) {
        $f
    } else {
        $f.FullName
    }

    if ([string]::IsNullOrWhiteSpace($path)) {
        return '<unknown>'
    }

    return $path.Replace($Root, '.')
}

function Dump-Files([string]$label, [string]$namePattern, [string]$extPattern = '\.(py|ts|tsx|md|toml|txt|json|ya?ml)$') {
    Section $label
    $files | Where-Object { $_.Name -match $namePattern -and $_.Name -match $extPattern } | ForEach-Object {
        Add-Text ("--- " + (Rel $_) + " ---")
        Add-Text (Get-Content $_.FullName -Raw -ErrorAction SilentlyContinue)
    }
}

Run "Environment" { python --version; node --version; npm --version; docker --version; git rev-parse HEAD; git status -s }

Section "Repository files"
Add-Text (($files | ForEach-Object { Rel $_ }) -join "`n")

Dump-Files "Dependency manifests and Docker" '^(requirements.*\.txt|pyproject\.toml|package\.json|Dockerfile.*|docker-compose\.ya?ml|vercel\.json|\.env\.example)$' '.*'

Section "GitHub Actions workflows"
$files | Where-Object { $_.FullName -match '\\\.github\\workflows\\' } | ForEach-Object {
    Add-Text ("--- " + (Rel $_) + " ---")
    Add-Text (Get-Content $_.FullName -Raw)
}

Run "Installed Python packages (relevant)" { pip list 2>&1 | Select-String -Pattern 'nlip|fastapi|pydantic|sqlalchemy|pytest|uvicorn|httpx' }
Run "pip show nlip-sdk" { pip show nlip-sdk; pip show nlip_sdk }

Dump-Files "NLIP adapter and NLIP tests" 'nlip'
Dump-Files "Identity / API key handling" '(auth|identity|credential|apikey|api_key|security)' '\.py$'
Dump-Files "Response inspection / redaction" '(inspect|redact|sanit|filter)' '\.py$'
Dump-Files "Rate limiter" '(rate|limit|throttl)' '\.py$'
Dump-Files "Audit chain" '(audit|chain)' '\.py$'
Dump-Files "Policy engine" '(polic|engine)' '\.py$'

Section "Hash / crypto usage (Python files)"
$files | Where-Object { $_.Extension -eq '.py' } | ForEach-Object {
    Select-String -Path $_.FullName -Pattern 'hashlib|sha256|bcrypt|argon2|hmac|pbkdf2|compare_digest|secrets\.' -ErrorAction SilentlyContinue |
        ForEach-Object { Add-Text ((Rel $_.Path | Out-String).Trim() + ":" + $_.LineNumber + ": " + $_.Line.Trim()) }
}

Section "Test function names"
$files | Where-Object { $_.Extension -eq '.py' -and $_.Name -match '^test_|_test\.py$' } | ForEach-Object {
    Select-String -Path $_.FullName -Pattern '^\s*(async\s+)?def test_' |
        ForEach-Object { Add-Text ((Rel $_.Path | Out-String).Trim() + ":" + $_.LineNumber + ": " + $_.Line.Trim()) }
}

Run "Pytest from repo root" { python -m pytest -v }
if (Test-Path (Join-Path $Root 'backend')) {
    Run "Pytest from backend folder" { Push-Location (Join-Path $Root 'backend'); python -m pytest -v; Pop-Location }
}
if (Test-Path (Join-Path $Root 'frontend')) {
    Run "Frontend build" { Push-Location (Join-Path $Root 'frontend'); npm install; npm run build; Pop-Location }
}

function Get-Snippet([string]$url, [int]$max = 8000) {
    $c = (Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 15).Content
    if ($c.Length -gt $max) { return $c.Substring(0, $max) + "`n...[truncated]" }
    return $c
}
Run "GET /api/health"            { Get-Snippet "http://127.0.0.1:8000/api/health" }
Run "GET /docs reachable"        { (Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8000/docs" -TimeoutSec 15).StatusCode }
Run "GET /api/dashboard/summary" { Get-Snippet "http://127.0.0.1:8000/api/dashboard/summary" }
Run "GET /api/audit-logs"        { Get-Snippet "http://127.0.0.1:8000/api/audit-logs" 12000 }
Run "GET /api/benchmark/results" { Get-Snippet "http://127.0.0.1:8000/api/benchmark/results" 12000 }

Add-Text "`n==== DONE ===="
Write-Host "Wrote $Out - review it for anything private, then upload it."
