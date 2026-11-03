//! Supervises the Python backend: picks a port, mints a per-launch token, spawns the process,
//! waits for `/api/health`, streams its output into a ring buffer and reports status changes to
//! the frontend as `backend://status` events.
//!
//! The child's stdin is a pipe that only this process holds. The backend exits when it reads EOF,
//! so it goes away with the shell even if the shell is killed without running `stop`.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::process::{Child, ChildStdin, Command};

const STATUS_EVENT: &str = "backend://status";
const LOG_CAPACITY: usize = 500;
/// First launch may have uv resolve and install the environment, so this is generous.
const READY_TIMEOUT: Duration = Duration::from_secs(180);
const STOP_GRACE: Duration = Duration::from_secs(3);

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum BackendStatus {
    Disabled,
    Starting,
    Ready { url: String, token: String },
    Failed { message: String },
    Stopped,
}

#[derive(Default)]
struct Inner {
    status: Option<BackendStatus>,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    logs: VecDeque<String>,
    /// Bumped on every start/stop so tasks from an older process can tell they're stale.
    generation: u64,
}

#[derive(Clone, Default)]
pub struct Backend(Arc<Mutex<Inner>>);

impl Backend {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn status(&self) -> BackendStatus {
        self.lock()
            .status
            .clone()
            .unwrap_or(BackendStatus::Starting)
    }

    fn set_status(&self, app: &AppHandle, generation: u64, status: BackendStatus) -> bool {
        let mut inner = self.lock();
        if inner.generation != generation {
            return false;
        }
        inner.status = Some(status.clone());
        drop(inner);
        let _ = app.emit(STATUS_EVENT, status);
        true
    }

    fn push_log(&self, line: String) {
        let mut inner = self.lock();
        if inner.logs.len() == LOG_CAPACITY {
            inner.logs.pop_front();
        }
        inner.logs.push_back(line);
    }

    fn last_log(&self) -> Option<String> {
        self.lock().logs.back().cloned()
    }

    /// Closes stdin so the backend shuts itself down, then kills it if it hasn't after a grace period.
    pub async fn stop(&self) {
        let (child, generation) = {
            let mut inner = self.lock();
            inner.generation += 1;
            inner.stdin = None;
            inner.status = Some(BackendStatus::Stopped);
            (inner.child.take(), inner.generation)
        };
        let Some(mut child) = child else { return };
        log::info!("stopping backend (generation {generation})");
        if tokio::time::timeout(STOP_GRACE, child.wait())
            .await
            .is_err()
        {
            log::warn!("backend ignored shutdown, killing it");
            let _ = child.kill().await;
        }
    }
}

struct LaunchSpec {
    program: PathBuf,
    args: Vec<String>,
    envs: Vec<(String, String)>,
}

/// Returns `None` when the backend is turned off (`APP_BACKEND=off`) or the project has none.
fn resolve_launch(app: &AppHandle, port: u16) -> Result<Option<LaunchSpec>, String> {
    if std::env::var("APP_BACKEND").is_ok_and(|v| v.eq_ignore_ascii_case("off")) {
        return Ok(None);
    }
    let Some(dir) = backend_dir(app) else {
        return Ok(None);
    };
    let program = find_uv()
        .ok_or("uv not found. Install it from https://docs.astral.sh/uv/ or set APP_UV.")?;

    let mut envs = Vec::new();
    if !cfg!(debug_assertions) {
        // The bundled project dir is read-only (signed .app, Program Files), so keep the venv in app data.
        let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
        envs.push((
            "UV_PROJECT_ENVIRONMENT".into(),
            data.join("backend-venv").display().to_string(),
        ));
    }

    Ok(Some(LaunchSpec {
        program,
        args: vec![
            "run".into(),
            "--quiet".into(),
            "--project".into(),
            dir.display().to_string(),
            "app-backend".into(),
            "--host".into(),
            "127.0.0.1".into(),
            "--port".into(),
            port.to_string(),
            "--exit-on-stdin-eof".into(),
        ],
        envs,
    }))
}

fn backend_dir(app: &AppHandle) -> Option<PathBuf> {
    let dir = match std::env::var_os("APP_BACKEND_DIR") {
        Some(dir) => PathBuf::from(dir),
        None if cfg!(debug_assertions) => Path::new(env!("CARGO_MANIFEST_DIR")).join("../backend"),
        None => app.path().resource_dir().ok()?.join("backend"),
    };
    dir.join("pyproject.toml").is_file().then_some(dir)
}

/// GUI apps on macOS don't inherit the login shell's PATH, so look in the usual install spots too.
fn find_uv() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("APP_UV") {
        return Some(PathBuf::from(path));
    }
    let exe = if cfg!(windows) { "uv.exe" } else { "uv" };
    let mut candidates: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).map(|d| d.join(exe)).collect())
        .unwrap_or_default();
    if let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) {
        let home = PathBuf::from(home);
        candidates.push(home.join(".local/bin").join(exe));
        candidates.push(home.join(".cargo/bin").join(exe));
    }
    candidates.push("/opt/homebrew/bin/uv".into());
    candidates.push("/usr/local/bin/uv".into());
    candidates.into_iter().find(|p| p.is_file())
}

fn free_port() -> std::io::Result<u16> {
    Ok(std::net::TcpListener::bind("127.0.0.1:0")?
        .local_addr()?
        .port())
}

fn new_token() -> String {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).expect("OS random source unavailable");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn pipe_lines<R: AsyncRead + Unpin + Send + 'static>(backend: Backend, stream: R) {
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stream).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            log::info!(target: "backend", "{line}");
            backend.push_log(line);
        }
    });
}

/// Starts (or restarts) the backend and supervises it until it exits or is stopped.
pub async fn start(app: AppHandle) {
    let backend = app.state::<Backend>().inner().clone();
    backend.stop().await;
    let generation = backend.lock().generation;

    let fail = |message: String| {
        log::error!("backend: {message}");
        backend.set_status(&app, generation, BackendStatus::Failed { message });
    };

    let port = match free_port() {
        Ok(port) => port,
        Err(e) => return fail(format!("no free port: {e}")),
    };
    let spec = match resolve_launch(&app, port) {
        Ok(Some(spec)) => spec,
        Ok(None) => {
            backend.set_status(&app, generation, BackendStatus::Disabled);
            return;
        }
        Err(e) => return fail(e),
    };
    backend.set_status(&app, generation, BackendStatus::Starting);

    let token = new_token();
    let mut cmd = Command::new(&spec.program);
    cmd.args(&spec.args)
        .envs(spec.envs)
        // Passed by env, not argv, so it doesn't show up in process listings.
        .env("APP_TOKEN", &token)
        .env("PYTHONUNBUFFERED", "1")
        .envs(app.path().app_data_dir().ok().map(|dir| ("APP_DATA_DIR", dir)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(e) => return fail(format!("could not run {}: {e}", spec.program.display())),
    };
    if let Some(out) = child.stdout.take() {
        pipe_lines(backend.clone(), out);
    }
    if let Some(err) = child.stderr.take() {
        pipe_lines(backend.clone(), err);
    }
    {
        let mut inner = backend.lock();
        if inner.generation != generation {
            return; // stopped while we were spawning; kill_on_drop cleans up
        }
        inner.stdin = child.stdin.take();
        inner.child = Some(child);
    }

    let url = format!("http://127.0.0.1:{port}");
    let client = reqwest::Client::new();
    let deadline = Instant::now() + READY_TIMEOUT;
    loop {
        if let Some(code) = exited(&backend, generation) {
            let detail = backend.last_log().unwrap_or_default();
            return fail(format!("exited during startup ({code}). {detail}"));
        }
        if backend.lock().generation != generation {
            return;
        }
        let health = client
            .get(format!("{url}/api/health"))
            .timeout(Duration::from_secs(1))
            .send()
            .await;
        if health.is_ok_and(|r| r.status().is_success()) {
            break;
        }
        if Instant::now() > deadline {
            return fail(format!("not healthy after {}s", READY_TIMEOUT.as_secs()));
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }

    log::info!("backend ready at {url}");
    backend.set_status(&app, generation, BackendStatus::Ready { url, token });

    loop {
        tokio::time::sleep(Duration::from_millis(500)).await;
        if backend.lock().generation != generation {
            return;
        }
        if let Some(code) = exited(&backend, generation) {
            return fail(format!("exited unexpectedly ({code})"));
        }
    }
}

/// `Some(description)` if this generation's process has exited.
fn exited(backend: &Backend, generation: u64) -> Option<String> {
    let mut inner = backend.lock();
    if inner.generation != generation {
        return None;
    }
    match inner.child.as_mut()?.try_wait() {
        Ok(Some(status)) => {
            inner.child = None;
            Some(status.to_string())
        }
        Ok(None) => None,
        Err(e) => Some(e.to_string()),
    }
}

#[tauri::command]
pub fn backend_status(backend: tauri::State<'_, Backend>) -> BackendStatus {
    backend.status()
}

#[tauri::command]
pub fn backend_restart(app: AppHandle) {
    tauri::async_runtime::spawn(start(app));
}

#[tauri::command]
pub fn backend_logs(backend: tauri::State<'_, Backend>) -> Vec<String> {
    backend.lock().logs.iter().cloned().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_serializes_with_a_state_tag() {
        let ready = BackendStatus::Ready {
            url: "http://127.0.0.1:1".into(),
            token: "t".into(),
        };
        assert_eq!(
            serde_json::to_value(ready).unwrap(),
            serde_json::json!({ "state": "ready", "url": "http://127.0.0.1:1", "token": "t" })
        );
        assert_eq!(
            serde_json::to_value(BackendStatus::Disabled).unwrap(),
            serde_json::json!({ "state": "disabled" })
        );
    }

    #[test]
    fn tokens_are_unique_hex() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 48);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    #[test]
    fn log_buffer_is_bounded() {
        let backend = Backend::default();
        for i in 0..LOG_CAPACITY + 10 {
            backend.push_log(i.to_string());
        }
        let inner = backend.lock();
        assert_eq!(inner.logs.len(), LOG_CAPACITY);
        assert_eq!(inner.logs.front().unwrap(), "10");
    }

    #[tokio::test]
    async fn stop_without_a_child_is_a_noop() {
        let backend = Backend::default();
        backend.stop().await;
        assert_eq!(backend.status(), BackendStatus::Stopped);
    }
}
