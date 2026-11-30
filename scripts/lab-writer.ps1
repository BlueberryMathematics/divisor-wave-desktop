# The lab writer on the overnight box. The lab gets its own Unsloth Studio (own studio home, port and
# skills folder), so the PR test tooling that installs, overlays and restarts the shared
# ~\.unsloth\studio on this machine never touches it. Then lab-runner, restarted if it dies.
# Run it from a scheduled task with /it: the GPU and the GitHub keyring aren't reachable over SSH.
param(
  [string]$Repo = "C:\git_dev\divisor-wave-desktop",
  [string]$Model = "unsloth/Qwen3-8B-GGUF",
  [string]$Variant = "Q4_K_M",
  [int]$Port = 8890,
  [int]$Parallel = 4,
  [int]$Context = 32768,
  # "vulkan" for GPUs with no prebuilt CUDA/ROCm llama.cpp (an RDNA 1 card on Windows); empty = auto.
  [string]$LlamaBackend = ""
)
$lab = "$HOME\.divisor-wave"
$dir = "$lab\lab"
New-Item -ItemType Directory -Force $dir | Out-Null
# Scheduled tasks start in system32, which Unsloth refuses to run from.
Set-Location $lab
$log = "$dir\writer.log"
function Say($m) { "$(Get-Date -Format s) $m" | Out-File -Append -Encoding utf8 $log }
function Alive { try { Invoke-RestMethod "http://127.0.0.1:$Port/api/liveness" -TimeoutSec 3 | Out-Null; $true } catch { $false } }

$env:UNSLOTH_STUDIO_HOME = "$lab\studio-home"
$env:UNSLOTH_STUDIO_SKILLS_HOME = "$lab\skills"
$py = "$env:UNSLOTH_STUDIO_HOME\unsloth_studio\Scripts\python.exe"
$unsloth = "$env:UNSLOTH_STUDIO_HOME\unsloth_studio\Scripts\unsloth.exe"

if ($LlamaBackend) { $env:UNSLOTH_LLAMA_CPP_BACKEND = $LlamaBackend }
$want = if ($LlamaBackend) { $LlamaBackend } else { "auto" }
$marker = "$env:UNSLOTH_STUDIO_HOME\lab-llama-backend.txt"
$have = Get-Content $marker -ErrorAction SilentlyContinue
if (-not (Test-Path $unsloth) -or $have -ne $want) {
  Say "installing Unsloth Studio into $env:UNSLOTH_STUDIO_HOME (llama.cpp backend: $want)"
  New-Item -ItemType Directory -Force $env:UNSLOTH_STUDIO_HOME | Out-Null
  # Empty stdin keeps the installer non-interactive (no "start now?" launch on 8888).
  '' | powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://unsloth.ai/install.ps1 | iex" *>> "$dir\install.log"
  Say "install exit $LASTEXITCODE, unsloth.exe present: $(Test-Path $unsloth)"
  if (Test-Path $unsloth) { Set-Content $marker $want }
}

# The lab's Unsloth Studio skills, from unsloth-skills, in the lab's own skills folder.
$skillsRepo = "$lab\unsloth-skills"
if (Test-Path $skillsRepo) { git -C $skillsRepo pull --quiet } else { git clone --quiet https://github.com/BlueberryMathematics/unsloth-skills.git $skillsRepo }
New-Item -ItemType Directory -Force $env:UNSLOTH_STUDIO_SKILLS_HOME | Out-Null
Get-ChildItem "$skillsRepo\skills\*\*\SKILL.md" | ForEach-Object {
  Copy-Item -Recurse -Force $_.Directory.FullName $env:UNSLOTH_STUDIO_SKILLS_HOME
}

if (-not (Alive)) {
  Say "starting Unsloth Studio on :$Port with $Model $Variant, $Parallel slots, $Context ctx"
  $p = Start-Process -PassThru -WindowStyle Hidden -WorkingDirectory $lab -FilePath $unsloth `
    -ArgumentList "studio", "run", "--model", $Model, "--gguf-variant", $Variant, "--port", $Port, "--parallel", $Parallel, "--max-seq-length", $Context `
    -RedirectStandardOutput "$dir\studio.log" -RedirectStandardError "$dir\studio.err"
  for ($i = 0; $i -lt 180 -and -not (Alive) -and -not $p.HasExited; $i++) { Start-Sleep 5 }
  if ($p.HasExited) { Say "Unsloth Studio exited ($($p.ExitCode)), see studio.err" }
}
Say "Unsloth Studio alive on :$Port $(Alive)"

$key = "$dir\unsloth-key"
if (-not (Test-Path $key)) {
  & $py "$Repo\scripts\make_unsloth_key.py" $key 2>&1 | ForEach-Object { "$_" } | Out-File -Append -Encoding utf8 $log
}

$env:DIVISOR_LAB_WRITER = "1"
$env:DIVISOR_MACHINE = "tester"
$env:UNSLOTH_URL = "http://127.0.0.1:$Port"
$env:UNSLOTH_MODEL = $Model
Set-Location "$Repo\backend"
while ($true) {
  Say "lab-runner starting"
  # Windows PowerShell's >> writes UTF-16; keep the log UTF-8.
  # python -m, not the lab-runner.exe shim: uv rebuilds that exe on sync and Application Control blocks the new one.
  uv run python -m app_backend.lab.runner 2>&1 | ForEach-Object { "$_" } | Out-File -Append -Encoding utf8 $log
  Say "lab-runner exited ($LASTEXITCODE), restarting in 30 s"
  Start-Sleep 30
}
