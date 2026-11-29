# The lab writer on the overnight box: Unsloth Studio with the lab model (if nothing serves :8888 yet),
# then lab-runner, restarted if it dies. Run it from a scheduled task with /it, so the GPU is reachable.
param(
  [string]$Repo = "C:\git_dev\divisor-wave-desktop",
  [string]$Model = "unsloth/Qwen3-8B-GGUF",
  [string]$Variant = "Q4_K_M",
  [int]$Parallel = 4,
  [int]$Context = 32768
)
$dir = "$HOME\.divisor-wave\lab"
New-Item -ItemType Directory -Force $dir | Out-Null
$log = "$dir\writer.log"
function Say($m) { "$(Get-Date -Format s) $m" | Out-File -Append -Encoding utf8 $log }
function Alive { try { Invoke-RestMethod http://127.0.0.1:8888/api/liveness -TimeoutSec 3 | Out-Null; $true } catch { $false } }

if (-not (Alive)) {
  Say "starting Unsloth Studio: $Model $Variant, $Parallel slots, $Context ctx"
  $unsloth = "$HOME\.unsloth\studio\unsloth_studio\Scripts\unsloth.exe"
  Start-Process -WindowStyle Hidden -FilePath $unsloth `
    -ArgumentList "studio", "run", "--model", $Model, "--gguf-variant", $Variant, "--parallel", $Parallel, "--max-seq-length", $Context `
    -RedirectStandardOutput "$dir\studio.log" -RedirectStandardError "$dir\studio.err"
  for ($i = 0; $i -lt 180 -and -not (Alive); $i++) { Start-Sleep 5 }
}
Say "Unsloth Studio alive: $(Alive)"

$env:DIVISOR_LAB_WRITER = "1"
$env:DIVISOR_MACHINE = "tester"
$env:UNSLOTH_MODEL = $Model
Set-Location "$Repo\backend"
while ($true) {
  Say "lab-runner starting"
  uv run lab-runner *>> $log
  Say "lab-runner exited ($LASTEXITCODE), restarting in 30 s"
  Start-Sleep 30
}
