# The lab

The Lab, Formulas and Chat pages drive the divisor-wave research lab: a model proposes formulas with a
checkable prediction, the formula lab (`divisor-lab`, from `BlueberryMathematics/unsloth-skills`) adds,
scores and tests them, and the model steers the next round.

## Engines

| engine | what | needs |
|---|---|---|
| Unsloth | Unsloth Studio's OpenAI API; the chat gets the lab as tool calls, the loop fans out `workers` proposers at once (Studio serves 4 slots by default) | Studio running with a model loaded, an inference key in `<data dir>/lab/unsloth-key` |
| Claude | `claude -p`; plain completions for the loop, the `lab` CLI as its tool in chat | Claude Code logged in (or `CLAUDE_CODE_OAUTH_TOKEN`) |
| Orchestrate | Claude leads, every batch of proposals goes to Unsloth workers via `lab propose-batch` | both |

## Machines

The formula db is synced through the private repo `BlueberryMathematics/divisor-wave-lab` (`lab.sql`, run
files, requests, heartbeats; one writer per file, so no merge conflicts). One machine is the writer: the
overnight box runs `lab-runner` with `DIVISOR_LAB_WRITER=1`, picks up runs other machines request, and
pushes `lab.sql` plus run progress every 10 minutes. Every other machine mirrors `lab.sql` read-only and
runs its own experiments in a scratch copy.

```bash
cd backend && uv run lab-runner            # the writer, headless
uv run lab top-formulas --limit 5          # the lab tools from a shell
```

Env: `APP_DATA_DIR` (default `~/.divisor-wave`), `DIVISOR_LAB_REPO`, `DIVISOR_MACHINE`, `UNSLOTH_URL`,
`UNSLOTH_MODEL`, `UNSLOTH_API_KEY`, `DIVISOR_CLAUDE_MODEL`.

## The overnight box (tester)

`scripts/lab-writer.ps1` gives the lab its own Unsloth Studio: its own studio home
(`~\.divisor-wave\studio-home`, installed on first run with the official installer), its own skills folder
(`~\.divisor-wave\skills`, copied from `unsloth-skills`) and port 8890. The PR test tooling on that machine
installs, overlays and restarts the shared `~\.unsloth\studio`; none of that reaches the lab. The model
defaults to `unsloth/Qwen3-8B-GGUF` Q4_K_M with 4 slots. tester has an RX 5700 XT (8 GB) and an RX 6500 XT (4 GB): there
is no prebuilt ROCm llama.cpp for RDNA 1 on Windows, so its `start-writer.ps1` passes `-LlamaBackend vulkan -Context 16384`
(the launcher reinstalls when the backend changes).
It mints the lab's inference key in that home, then keeps `lab-runner` going.

Register it once so it runs in the desktop session (the GPU and the GitHub keyring aren't reachable from
a plain SSH process):

```powershell
schtasks /create /tn DivisorLabWriter /sc onlogon /it /f /tr "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\git_dev\divisor-wave-desktop\scripts\lab-writer.ps1"
schtasks /run /tn DivisorLabWriter
```

Logs: `~\.divisor-wave\lab\writer.log`, `studio.log`, `install.log`. Stop: `schtasks /end /tn DivisorLabWriter`.
