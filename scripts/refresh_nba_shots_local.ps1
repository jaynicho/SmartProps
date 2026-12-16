# Run from the SmartProps repository root in Windows PowerShell.
# This fetches NBA Stats locally, validates the isolated shadow cache, then commits it.
$ErrorActionPreference = "Stop"
python --version
if ($LASTEXITCODE -ne 0) { throw "Python is not installed or not on PATH." }
python -m pip install --upgrade nba_api
if ($LASTEXITCODE -ne 0) { throw "Could not install nba_api." }
python -m py_compile scripts/refresh_nba_shots.py scripts/validate_shot_cache.py
if ($LASTEXITCODE -ne 0) { throw "Python syntax validation failed." }
python -m unittest discover -s tests -p "test_refresh_nba_shots.py" -v
if ($LASTEXITCODE -ne 0) { throw "Collector tests failed." }
python scripts/refresh_nba_shots.py --max-players 8 --refresh-after-days 7
if ($LASTEXITCODE -ne 0) { throw "NBA Stats local refresh failed." }
python scripts/validate_shot_cache.py --dir data/nba_shots_v2 --max-age-hours 168
if ($LASTEXITCODE -ne 0) { throw "Shot cache audit failed; nothing will be committed." }
git add data/nba_shots_v2/
$changes = git diff --cached --name-only
if (-not $changes) {
    Write-Host "No cache changes to commit. Existing live data remains untouched."
    exit 0
}
git commit -m "Refresh NBA Stats shadow shot charts from local machine"
if ($LASTEXITCODE -ne 0) { throw "Git commit failed." }
Write-Host "Validated shadow cache committed. Push with: git push"
