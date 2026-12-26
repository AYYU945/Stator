use notify::{Event, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{ipc::Channel, AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

const INPUT_PLACEHOLDER: &str = "__STATOR_INPUT__";
const OUTPUT_PLACEHOLDER: &str = "__STATOR_OUTPUT__";
const PROGRESS_THROTTLE: Duration = Duration::from_millis(55);
const HARDWARE_ENCODER_CANDIDATES: &[&str] = &[
    "h264_nvenc",
    "h264_qsv",
    "h264_amf",
    "h264_videotoolbox",
];
const SUPPORTED_LOCAL_EXTS: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "avif", "heic", "heif", "gif", "svg", "bmp", "tiff", "tif",
    "mp4", "mov", "mkv", "webm", "avi", "m4v", "json",
];

#[derive(Default)]
pub struct FfmpegJobState(pub Arc<Mutex<HashMap<String, u32>>>);

#[derive(Default)]
pub struct AgentWatcherState(pub Mutex<Option<notify::RecommendedWatcher>>);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopDiagnostics {
    pub platform: String,
    pub arch: String,
    pub cpu_cores: usize,
    pub app_version: String,
    pub native_ffmpeg_available: bool,
    pub native_ffmpeg_path: Option<String>,
    pub native_ffmpeg_version: Option<String>,
    pub hardware_encoders: Vec<String>,
    pub recommended_encoder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchOutputFile {
    pub filename: String,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchWriteResult {
    pub written_count: usize,
    pub written_paths: Vec<String>,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeFfmpegRequest {
    pub input_bytes: Vec<u8>,
    pub input_ext: String,
    pub output_ext: String,
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeFfmpegResult {
    pub output_bytes: Vec<u8>,
    pub elapsed_ms: u64,
    pub stderr_tail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeFfmpegPathRequest {
    pub job_id: String,
    pub input_path: String,
    pub output_path: String,
    pub args: Vec<String>,
    pub duration_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegProgressEvent {
    pub job_id: String,
    pub fps: f64,
    pub speed: String,
    pub out_time_ms: u64,
    pub percent: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeFfmpegPathResult {
    pub output_path: String,
    pub output_bytes_len: u64,
    pub elapsed_ms: u64,
    pub command_line: String,
    pub stderr_tail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LocalDirectoryEntry {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub has_exif_header: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentHandoffPending {
    pub schema: String,
    pub id: String,
    pub image_path: String,
    pub workspace_dir: String,
    pub instruction: String,
    pub mode: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentHandoffResult {
    pub schema: String,
    pub id: String,
    pub status: String,
    pub output_path: Option<String>,
    pub note: String,
    pub completed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentHandoffPayload {
    pub handoff_dir: String,
    pub pending: AgentHandoffPending,
    pub image_bytes: Option<Vec<u8>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompleteHandoffRequest {
    pub handoff_dir: String,
    pub id: String,
    pub note: String,
    pub output_filename: Option<String>,
    pub output_bytes: Option<Vec<u8>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompleteHandoffResponse {
    pub result_path: String,
    pub output_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSessionInfo {
    pub pid: u32,
    pub client_name: String,
    pub client_version: Option<String>,
    pub workspace_dir: Option<String>,
    pub started_at: Option<String>,
    pub updated_at: Option<String>,
    pub active_tool: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentActivityPayload {
    pub state_dir: String,
    pub sessions: Vec<AgentSessionInfo>,
    pub events: Vec<serde_json::Value>,
    pub pending_handoffs: Vec<AgentHandoffPending>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpClientStatus {
    pub id: String,
    pub name: String,
    pub config_path: String,
    pub status: String,
    pub configured_entry: Option<serde_json::Value>,
    pub issue_reason: Option<String>,
    pub manual_command: String,
    pub manual_snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectMcpClientRequest {
    pub client_id: String,
    pub mcp_script_path: String,
    pub node_binary: Option<String>,
    pub dry_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectMcpClientResponse {
    pub config_path: String,
    pub backup_path: Option<String>,
    pub preview_diff: String,
    pub will_create_file: bool,
    pub status: String,
}

fn configure_hidden_command(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let _ = cmd;
}

/// Validates a single output filename and rejects path traversal, separators, or empty names.
pub fn validate_safe_filename(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Filename cannot be empty.".to_string());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains('\0') {
        return Err(format!("Unsafe path separator in filename: {trimmed}"));
    }
    if trimmed == "." || trimmed == ".." || trimmed.contains("..") {
        return Err(format!("Path traversal rejected in filename: {trimmed}"));
    }
    let p = Path::new(trimmed);
    let mut components = p.components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(trimmed.to_string()),
        _ => Err(format!("Filename must be a single file name: {trimmed}")),
    }
}

/// Validates a safe media file extension (alphanumeric only, 1..10 chars).
pub fn validate_safe_extension(ext: &str) -> Result<String, String> {
    let clean = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    if clean.is_empty() || clean.len() > 10 || !clean.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(format!("Invalid file extension: {ext}"));
    }
    Ok(clean)
}

fn validate_https_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if !trimmed.starts_with("https://") {
        return Err("Only https:// URLs are allowed.".to_string());
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("URL contains invalid whitespace or control characters.".to_string());
    }
    if trimmed.len() <= "https://".len() {
        return Err("URL cannot be empty.".to_string());
    }
    Ok(trimmed.to_string())
}

fn validate_local_media_path(raw: &str, label: &str) -> Result<PathBuf, String> {
    const BLOCKED_PROTOCOLS: &[&str] = &[
        "http://", "https://", "ftp://", "file:", "pipe:", "concat:", "subfile:",
    ];
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(format!("{label} cannot be empty."));
    }
    if trimmed.contains('\0') {
        return Err(format!("NUL byte rejected in {label}."));
    }
    let lower = trimmed.to_ascii_lowercase();
    for proto in BLOCKED_PROTOCOLS {
        if lower.contains(proto) {
            return Err(format!("Protocol rejected in {label}: {trimmed}"));
        }
    }
    let p = PathBuf::from(trimmed);
    if p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err(format!("Path traversal rejected in {label}: {trimmed}"));
    }
    Ok(p)
}

/// Rejects unsafe FFmpeg arguments (protocol URLs, shell meta, or arbitrary host paths).
pub fn validate_ffmpeg_args(args: &[String]) -> Result<(), String> {
    const BLOCKED_PROTOCOLS: &[&str] = &[
        "http://", "https://", "ftp://", "file:", "pipe:", "concat:", "subfile:",
    ];
    for arg in args {
        if arg.contains('\0') {
            return Err("NUL byte rejected in ffmpeg argument.".to_string());
        }
        let lower = arg.to_ascii_lowercase();
        for proto in BLOCKED_PROTOCOLS {
            if lower.contains(proto) {
                return Err(format!(
                    "Network or stream protocol rejected in ffmpeg args: {arg}"
                ));
            }
        }
        if arg.contains("..") && (arg.contains('/') || arg.contains('\\')) {
            return Err(format!("Path traversal rejected in ffmpeg argument: {arg}"));
        }
        if arg == INPUT_PLACEHOLDER || arg == OUTPUT_PLACEHOLDER {
            continue;
        }
        let path_candidate = Path::new(arg);
        if path_candidate.is_absolute() && arg != "/dev/null" {
            return Err(format!(
                "Absolute host paths are not permitted in ffmpeg args: {arg}"
            ));
        }
    }
    Ok(())
}

fn find_native_ffmpeg() -> (Option<String>, Option<String>) {
    let candidates: Vec<PathBuf> = {
        let mut list = vec![PathBuf::from("ffmpeg")];
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                list.push(dir.join(if cfg!(windows) {
                    "ffmpeg.exe"
                } else {
                    "ffmpeg"
                }));
            }
        }
        #[cfg(target_os = "macos")]
        {
            list.push(PathBuf::from("/opt/homebrew/bin/ffmpeg"));
            list.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        }
        #[cfg(target_os = "linux")]
        {
            list.push(PathBuf::from("/usr/bin/ffmpeg"));
            list.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        }
        list
    };

    for cand in candidates {
        let mut cmd = Command::new(&cand);
        cmd.arg("-version");
        configure_hidden_command(&mut cmd);
        if let Ok(output) = cmd.output() {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                let version_line = stdout.lines().next().map(|s| s.trim().to_string());
                let resolved = cand.to_string_lossy().to_string();
                return (Some(resolved), version_line);
            }
        }
    }
    (None, None)
}

fn probe_hardware_encoders(ffmpeg_path: &str) -> Vec<String> {
    let mut cmd = Command::new(ffmpeg_path);
    cmd.args(["-hide_banner", "-encoders"]);
    configure_hidden_command(&mut cmd);
    let Ok(output) = cmd.output() else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut found = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim_start();
        if !trimmed.starts_with('V') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let _flags = parts.next();
        if let Some(encoder_name) = parts.next() {
            if HARDWARE_ENCODER_CANDIDATES.contains(&encoder_name)
                && !found.iter().any(|e| e == encoder_name)
            {
                found.push(encoder_name.to_string());
            }
        }
    }
    found
}

fn pick_recommended_encoder(hw: &[String]) -> String {
    hw.first()
        .cloned()
        .unwrap_or_else(|| "libx264".to_string())
}

#[derive(Default)]
pub struct ProgressAccumulator {
    fps: f64,
    speed: String,
    out_time_ms: u64,
}

/// Returns true when a progress event should be sent over IPC (throttled, except final `end`).
pub fn should_emit_progress(last_emit: Option<Instant>, now: Instant, is_end: bool, min_interval: Duration) -> bool {
    if is_end {
        return true;
    }
    match last_emit {
        None => true,
        Some(prev) => now.saturating_duration_since(prev) >= min_interval,
    }
}

/// Parses a single `ffmpeg -progress pipe:1` key=value line and emits an event on `progress=...`.
pub fn parse_ffmpeg_progress_line(
    line: &str,
    job_id: &str,
    duration_ms: Option<u64>,
    state: &mut ProgressAccumulator,
) -> Option<FfmpegProgressEvent> {
    let trimmed = line.trim();
    let (key, val) = trimmed.split_once('=')?;
    match key {
        "fps" => {
            if let Ok(parsed) = val.trim().parse::<f64>() {
                state.fps = parsed;
            }
        }
        "speed" => {
            state.speed = val.trim().to_string();
        }
        "out_time_us" => {
            if let Ok(us) = val.trim().parse::<i64>() {
                if us >= 0 {
                    state.out_time_ms = (us as u64) / 1000;
                }
            }
        }
        "out_time_ms" => {
            // Note: FFmpeg's `out_time_ms` field in `-progress` is actually microseconds.
            if let Ok(us) = val.trim().parse::<i64>() {
                if us >= 0 {
                    state.out_time_ms = (us as u64) / 1000;
                }
            }
        }
        "out_time" => {
            if let Some(ms) = parse_ffmpeg_timestamp_ms(val.trim()) {
                state.out_time_ms = ms;
            }
        }
        "progress" => {
            let is_end = val.trim() == "end";
            let percent = duration_ms.and_then(|dur| {
                if dur == 0 {
                    None
                } else if is_end {
                    Some(100.0)
                } else {
                    Some(((state.out_time_ms as f64 / dur as f64) * 100.0).clamp(0.0, 99.9))
                }
            });
            return Some(FfmpegProgressEvent {
                job_id: job_id.to_string(),
                fps: state.fps,
                speed: if state.speed.is_empty() {
                    "0x".to_string()
                } else {
                    state.speed.clone()
                },
                out_time_ms: state.out_time_ms,
                percent,
            });
        }
        _ => {}
    }
    None
}

fn parse_ffmpeg_timestamp_ms(ts: &str) -> Option<u64> {
    let mut parts = ts.split(':');
    let h: f64 = parts.next()?.parse().ok()?;
    let m: f64 = parts.next()?.parse().ok()?;
    let s: f64 = parts.next()?.parse().ok()?;
    let total_ms = (h * 3600.0 + m * 60.0 + s) * 1000.0;
    if total_ms.is_finite() && total_ms >= 0.0 {
        Some(total_ms.round() as u64)
    } else {
        None
    }
}

fn terminate_pid(pid: u32) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        configure_hidden_command(&mut cmd);
        let status = cmd
            .status()
            .map_err(|e| format!("Failed invoking taskkill for PID {pid}: {e}"))?;
        if !status.success() {
            return Err(format!("taskkill exited with status {status} for PID {pid}"));
        }
        return Ok(());
    }
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        let status = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status()
            .map_err(|e| format!("Failed invoking kill for PID {pid}: {e}"))?;
        if !status.success() {
            return Err(format!("kill exited with status {status} for PID {pid}"));
        }
        return Ok(());
    }
    #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
    {
        Err(format!("Unsupported platform for canceling PID {pid}"))
    }
}

fn is_pid_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("tasklist");
        cmd.args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"]);
        configure_hidden_command(&mut cmd);
        if let Ok(output) = cmd.output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            return stdout.contains(&format!("\"{pid}\""));
        }
        return false;
    }
    #[cfg(target_os = "linux")]
    {
        return Path::new(&format!("/proc/{pid}")).exists();
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("ps")
            .args(["-p", &pid.to_string(), "-o", "pid="])
            .output()
        {
            return output.status.success() && !String::from_utf8_lossy(&output.stdout).trim().is_empty();
        }
        return false;
    }
    #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
    {
        false
    }
}

fn build_local_entry(path: &Path) -> Option<LocalDirectoryEntry> {
    if !path.is_file() {
        return None;
    }
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if !SUPPORTED_LOCAL_EXTS.contains(&ext.as_str()) {
        return None;
    }
    let meta = fs::metadata(path).ok()?;
    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let name = path.file_name()?.to_string_lossy().to_string();
    let has_exif_header = peek_exif_header(path, &ext);
    Some(LocalDirectoryEntry {
        path: path.to_string_lossy().to_string(),
        name,
        ext,
        size_bytes: meta.len(),
        modified_ms,
        has_exif_header,
    })
}

fn peek_exif_header_bytes(slice: &[u8], ext: &str) -> bool {
    match ext {
        "jpg" | "jpeg" => {
            if slice.len() < 4 || slice[0] != 0xFF || slice[1] != 0xD8 {
                return false;
            }
            let mut i = 2usize;
            while i + 4 <= slice.len() {
                if slice[i] != 0xFF {
                    i += 1;
                    continue;
                }
                let marker = slice[i + 1];
                if marker == 0xDA || marker == 0xD9 {
                    break;
                }
                if marker == 0xD8 || (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
                    i += 2;
                    continue;
                }
                let seg_len = u16::from_be_bytes([slice[i + 2], slice[i + 3]]) as usize;
                if seg_len < 2 {
                    break;
                }
                if marker == 0xE1 && i + 10 <= slice.len() && &slice[i + 4..i + 10] == b"Exif\0\0" {
                    return true;
                }
                i += 2 + seg_len;
            }
            false
        }
        "png" => {
            const PNG_SIG: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
            if slice.len() < 16 || !slice.starts_with(PNG_SIG) {
                return false;
            }
            let mut i = 8usize;
            while i + 8 <= slice.len() {
                let len = u32::from_be_bytes([slice[i], slice[i + 1], slice[i + 2], slice[i + 3]]) as usize;
                let chunk_type = &slice[i + 4..i + 8];
                if chunk_type == b"eXIf" {
                    return true;
                }
                if chunk_type == b"IDAT" || chunk_type == b"IEND" {
                    break;
                }
                let Some(next) = i.checked_add(12).and_then(|v| v.checked_add(len)) else {
                    break;
                };
                i = next;
            }
            false
        }
        "webp" => {
            slice.len() >= 16
                && &slice[0..4] == b"RIFF"
                && &slice[8..12] == b"WEBP"
                && slice.windows(4).any(|w| w == b"EXIF")
        }
        _ => false,
    }
}

fn peek_exif_header(path: &Path, ext: &str) -> bool {
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let mut buf = vec![0u8; 65536];
    let Ok(n) = file.read(&mut buf) else {
        return false;
    };
    peek_exif_header_bytes(&buf[..n], ext)
}

/// Losslessly strips EXIF metadata segments/chunks from JPEG, PNG, and WebP bytes.
pub fn strip_exif_bytes(input: &[u8], ext: &str) -> Result<Vec<u8>, String> {
    match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => {
            if input.len() < 4 || input[0] != 0xFF || input[1] != 0xD8 {
                return Err("Invalid JPEG header.".to_string());
            }
            let mut out = Vec::with_capacity(input.len());
            out.extend_from_slice(&input[0..2]);
            let mut i = 2usize;
            while i < input.len() {
                if input[i] != 0xFF || i + 1 >= input.len() {
                    out.extend_from_slice(&input[i..]);
                    break;
                }
                let marker = input[i + 1];
                if marker == 0xDA || marker == 0xD9 {
                    out.extend_from_slice(&input[i..]);
                    break;
                }
                if marker == 0xD8 || (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
                    out.extend_from_slice(&input[i..i + 2]);
                    i += 2;
                    continue;
                }
                if i + 4 > input.len() {
                    out.extend_from_slice(&input[i..]);
                    break;
                }
                let seg_len = u16::from_be_bytes([input[i + 2], input[i + 3]]) as usize;
                if seg_len < 2 || i + 2 + seg_len > input.len() {
                    out.extend_from_slice(&input[i..]);
                    break;
                }
                let is_exif = marker == 0xE1
                    && i + 10 <= input.len()
                    && &input[i + 4..i + 10] == b"Exif\0\0";
                if !is_exif {
                    out.extend_from_slice(&input[i..i + 2 + seg_len]);
                }
                i += 2 + seg_len;
            }
            Ok(out)
        }
        "png" => {
            const PNG_SIG: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
            if input.len() < 16 || !input.starts_with(PNG_SIG) {
                return Err("Invalid PNG header.".to_string());
            }
            let mut out = Vec::with_capacity(input.len());
            out.extend_from_slice(PNG_SIG);
            let mut i = 8usize;
            while i + 12 <= input.len() {
                let len = u32::from_be_bytes([input[i], input[i + 1], input[i + 2], input[i + 3]]) as usize;
                let Some(end) = i.checked_add(12).and_then(|v| v.checked_add(len)) else {
                    out.extend_from_slice(&input[i..]);
                    break;
                };
                if end > input.len() {
                    out.extend_from_slice(&input[i..]);
                    break;
                }
                let chunk_type = &input[i + 4..i + 8];
                if chunk_type != b"eXIf" {
                    out.extend_from_slice(&input[i..end]);
                }
                i = end;
            }
            Ok(out)
        }
        "webp" => {
            if input.len() < 12 || &input[0..4] != b"RIFF" || &input[8..12] != b"WEBP" {
                return Err("Invalid WebP header.".to_string());
            }
            let mut out = Vec::with_capacity(input.len());
            out.extend_from_slice(&input[0..12]);
            let mut i = 12usize;
            while i + 8 <= input.len() {
                let chunk_id = &input[i..i + 4];
                let chunk_size = u32::from_le_bytes([
                    input[i + 4],
                    input[i + 5],
                    input[i + 6],
                    input[i + 7],
                ]) as usize;
                let padded = chunk_size + (chunk_size % 2);
                let Some(end) = i.checked_add(8).and_then(|v| v.checked_add(padded)) else {
                    out.extend_from_slice(&input[i..]);
                    break;
                };
                if end > input.len() {
                    out.extend_from_slice(&input[i..]);
                    break;
                }
                if chunk_id != b"EXIF" {
                    let start_pos = out.len();
                    out.extend_from_slice(&input[i..end]);
                    // Clear the VP8X EXIF metadata flag bit (0x08) when stripping EXIF chunks.
                    if chunk_id == b"VP8X" && chunk_size >= 1 && start_pos + 8 < out.len() {
                        out[start_pos + 8] &= !0x08;
                    }
                }
                i = end;
            }
            if out.len() >= 12 {
                let riff_size = (out.len() - 8) as u32;
                out[4..8].copy_from_slice(&riff_size.to_le_bytes());
            }
            Ok(out)
        }
        other => Err(format!("EXIF stripping supports JPEG, PNG, and WebP (got .{other}).")),
    }
}

fn allow_path_in_asset_scope(app: &AppHandle, path: &Path, is_dir: bool) {
    let scope = app.asset_protocol_scope();
    if is_dir {
        let _ = scope.allow_directory(path, true);
    } else {
        let _ = scope.allow_file(path);
    }
}

fn resolve_home_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        if let Some(p) = std::env::var_os("USERPROFILE") {
            return Some(PathBuf::from(p));
        }
    }
    if let Some(p) = std::env::var_os("HOME") {
        return Some(PathBuf::from(p));
    }
    #[cfg(windows)]
    {
        if let (Some(drive), Some(path)) = (std::env::var_os("HOMEDRIVE"), std::env::var_os("HOMEPATH")) {
            return Some(PathBuf::from(format!(
                "{}{}",
                drive.to_string_lossy(),
                path.to_string_lossy()
            )));
        }
    }
    None
}

pub fn resolve_agent_state_dir() -> PathBuf {
    if let Ok(override_dir) = std::env::var("STATOR_AGENT_STATE_DIR") {
        if !override_dir.trim().is_empty() {
            return PathBuf::from(override_dir.trim());
        }
    }
    #[cfg(windows)]
    {
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            return PathBuf::from(local).join("Stator").join("agent");
        }
        if let Some(home) = resolve_home_dir() {
            return home.join("AppData").join("Local").join("Stator").join("agent");
        }
        return std::env::temp_dir().join("Stator").join("agent");
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = resolve_home_dir() {
            return home
                .join("Library")
                .join("Application Support")
                .join("Stator")
                .join("agent");
        }
        return std::env::temp_dir().join("Stator").join("agent");
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
            let s = xdg.to_string_lossy();
            if !s.trim().is_empty() {
                return PathBuf::from(s.trim()).join("stator").join("agent");
            }
        }
        if let Some(home) = resolve_home_dir() {
            return home.join(".local").join("share").join("stator").join("agent");
        }
        std::env::temp_dir().join("stator").join("agent")
    }
}

fn read_live_sessions(state_dir: &Path) -> Vec<AgentSessionInfo> {
    let sessions_dir = state_dir.join("sessions");
    let Ok(entries) = fs::read_dir(&sessions_dir) else {
        return Vec::new();
    };
    let mut active = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(session) = serde_json::from_str::<AgentSessionInfo>(&raw) else {
            continue;
        };
        if is_pid_alive(session.pid) {
            active.push(session);
        } else {
            let _ = fs::remove_file(&path);
        }
    }
    active
}

fn client_matches_session(client_id: &str, session_client_name: &str) -> bool {
    let name = session_client_name.to_ascii_lowercase();
    match client_id {
        "antigravity" => name.contains("antigravity") || name.contains("gemini"),
        "claude-code" => name.contains("claude"),
        "codex" => name.contains("codex") || name.contains("openai"),
        _ => false,
    }
}

fn escape_toml_basic_string(input: &str) -> String {
    input.replace('\\', "\\\\").replace('"', "\\\"")
}

/// Merges only `mcpServers.stator` into a JSON MCP config without disturbing existing servers.
pub fn merge_json_mcp_config(
    existing: Option<&str>,
    node_bin: &str,
    script_path: &str,
) -> Result<String, String> {
    let mut root: serde_json::Value = match existing {
        Some(raw) if !raw.trim().is_empty() => serde_json::from_str(raw)
            .map_err(|e| format!("Existing JSON config is invalid: {e}"))?,
        _ => serde_json::json!({}),
    };
    let obj = root
        .as_object_mut()
        .ok_or_else(|| "Existing JSON config root must be an object.".to_string())?;
    let servers = obj
        .entry("mcpServers".to_string())
        .or_insert_with(|| serde_json::json!({}));
    let servers_obj = servers
        .as_object_mut()
        .ok_or_else(|| "`mcpServers` in config must be an object.".to_string())?;
    servers_obj.insert(
        "stator".to_string(),
        serde_json::json!({
            "command": node_bin,
            "args": [script_path]
        }),
    );
    let mut formatted = serde_json::to_string_pretty(&root)
        .map_err(|e| format!("Failed serializing merged JSON config: {e}"))?;
    formatted.push('\n');
    Ok(formatted)
}

/// Replaces or appends `[mcp_servers.stator]` in Codex's TOML config without touching other tables.
pub fn merge_codex_toml_config(
    existing: Option<&str>,
    node_bin: &str,
    script_path: &str,
) -> String {
    let block = format!(
        "[mcp_servers.stator]\ncommand = \"{}\"\nargs = [\"{}\"]\n",
        escape_toml_basic_string(node_bin),
        escape_toml_basic_string(script_path)
    );
    let Some(raw) = existing else {
        return block;
    };
    if raw.trim().is_empty() {
        return block;
    }

    let mut out = String::new();
    let mut skipping = false;
    let mut replaced = false;
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            if trimmed == "[mcp_servers.stator]" {
                skipping = true;
                if !replaced {
                    if !out.is_empty() && !out.ends_with("\n\n") {
                        out.push('\n');
                    }
                    out.push_str(&block);
                    replaced = true;
                }
                continue;
            }
            if skipping {
                skipping = false;
                if !out.ends_with("\n\n") {
                    out.push('\n');
                }
            }
        }
        if !skipping {
            out.push_str(line);
            out.push('\n');
        }
    }

    if !replaced {
        if !out.ends_with("\n\n") {
            if !out.ends_with('\n') {
                out.push('\n');
            }
            out.push('\n');
        }
        out.push_str(&block);
    }
    out
}

fn build_line_diff(before: &str, after: &str) -> String {
    if before == after {
        return "No changes required.".to_string();
    }
    let mut lines = Vec::new();
    for b in before.lines() {
        if !after.lines().any(|a| a == b) {
            lines.push(format!("- {b}"));
        }
    }
    for a in after.lines() {
        if !before.lines().any(|b| b == a) {
            lines.push(format!("+ {a}"));
        }
    }
    if lines.is_empty() {
        after.to_string()
    } else {
        lines.join("\n")
    }
}

fn write_config_with_backup(config_path: &Path, new_content: &str) -> Result<Option<String>, String> {
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed creating config directory {}: {e}", parent.display()))?;
    }
    let backup_path = if config_path.exists() {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let bak_name = format!(
            "{}.{ts}.bak",
            config_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("config")
        );
        let bak = config_path.with_file_name(bak_name);
        fs::copy(config_path, &bak)
            .map_err(|e| format!("Failed creating backup {}: {e}", bak.display()))?;
        Some(bak.to_string_lossy().to_string())
    } else {
        None
    };

    let tmp_name = format!(
        ".{}.stator.tmp",
        config_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("config")
    );
    let tmp_path = config_path.with_file_name(tmp_name);
    fs::write(&tmp_path, new_content)
        .map_err(|e| format!("Failed writing temp config {}: {e}", tmp_path.display()))?;
    if let Err(err) = fs::rename(&tmp_path, config_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!(
            "Failed atomically replacing {}: {err}",
            config_path.display()
        ));
    }
    Ok(backup_path)
}

fn extract_codex_stator_block(raw: &str) -> Option<(Option<String>, Vec<String>)> {
    let mut in_section = false;
    let mut command: Option<String> = None;
    let mut args: Vec<String> = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            in_section = trimmed == "[mcp_servers.stator]";
            continue;
        }
        if !in_section || trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some(val) = trimmed.strip_prefix("command").and_then(|s| s.trim_start().strip_prefix('=')) {
            let unquoted = val.trim().trim_matches('"').trim_matches('\'');
            command = Some(unquoted.replace("\\\\", "\\"));
        } else if let Some(val) = trimmed.strip_prefix("args").and_then(|s| s.trim_start().strip_prefix('=')) {
            if let Ok(parsed) = serde_json::from_str::<Vec<String>>(val.trim()) {
                args = parsed;
            }
        }
    }
    if command.is_some() || !args.is_empty() {
        Some((command, args))
    } else {
        None
    }
}

fn inspect_script_target(args: &[String]) -> Option<String> {
    for arg in args {
        let lower = arg.to_ascii_lowercase();
        if lower.ends_with("mcp.js") || lower.ends_with(".js") || lower.ends_with(".mjs") {
            let p = Path::new(arg);
            if !p.exists() {
                return Some(format!("Configured script not found on disk: {arg}"));
            }
        }
    }
    None
}

fn unique_temp_dir() -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!("stator_native_{}_{}", std::process::id(), nanos))
}

fn mcp_client_config_path(client_id: &str) -> Result<(String, PathBuf, &'static str), String> {
    let home = resolve_home_dir().ok_or_else(|| "Could not determine user home directory.".to_string())?;
    match client_id {
        "antigravity" => Ok((
            "Antigravity".to_string(),
            home.join(".gemini").join("config").join("mcp_config.json"),
            "json",
        )),
        "claude-code" => Ok((
            "Claude Code".to_string(),
            home.join(".claude.json"),
            "json",
        )),
        "codex" => Ok((
            "OpenAI Codex".to_string(),
            home.join(".codex").join("config.toml"),
            "toml",
        )),
        other => Err(format!("Unsupported MCP client id: {other}")),
    }
}

fn build_client_status(client_id: &str, live_sessions: &[AgentSessionInfo]) -> McpClientStatus {
    let (name, path, kind) = match mcp_client_config_path(client_id) {
        Ok(v) => v,
        Err(_) => {
            return McpClientStatus {
                id: client_id.to_string(),
                name: client_id.to_string(),
                config_path: String::new(),
                status: "not_configured".to_string(),
                configured_entry: None,
                issue_reason: Some("Home directory unavailable.".to_string()),
                manual_command: String::new(),
                manual_snippet: String::new(),
            };
        }
    };

    let placeholder_script = "<STATOR_REPO>/packages/stator-agent/dist/mcp.js";
    let (manual_command, manual_snippet) = match client_id {
        "claude-code" => (
            format!("claude mcp add stator -- node {placeholder_script}"),
            format!(
                "{{\n  \"mcpServers\": {{\n    \"stator\": {{\n      \"command\": \"node\",\n      \"args\": [\"{placeholder_script}\"]\n    }}\n  }}\n}}"
            ),
        ),
        "codex" => (
            format!("codex mcp add stator -- node {placeholder_script}"),
            format!(
                "[mcp_servers.stator]\ncommand = \"node\"\nargs = [\"{placeholder_script}\"]"
            ),
        ),
        _ => (
            format!("node {placeholder_script}"),
            format!(
                "{{\n  \"mcpServers\": {{\n    \"stator\": {{\n      \"command\": \"node\",\n      \"args\": [\"{placeholder_script}\"]\n    }}\n  }}\n}}"
            ),
        ),
    };

    let is_active_now = live_sessions
        .iter()
        .any(|s| client_matches_session(client_id, &s.client_name));

    let raw_opt = fs::read_to_string(&path).ok();
    let mut configured_entry: Option<serde_json::Value> = None;
    let mut issue_reason: Option<String> = None;

    if let Some(raw) = raw_opt {
        if kind == "json" {
            match serde_json::from_str::<serde_json::Value>(&raw) {
                Ok(val) => {
                    if let Some(entry) = val.get("mcpServers").and_then(|s| s.get("stator")) {
                        configured_entry = Some(entry.clone());
                        let args_vec: Vec<String> = entry
                            .get("args")
                            .and_then(|a| a.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                                    .collect()
                            })
                            .unwrap_or_default();
                        issue_reason = inspect_script_target(&args_vec);
                    }
                }
                Err(e) => {
                    issue_reason = Some(format!("Malformed JSON config: {e}"));
                }
            }
        } else if let Some((cmd, args)) = extract_codex_stator_block(&raw) {
            configured_entry = Some(serde_json::json!({
                "command": cmd.unwrap_or_else(|| "node".to_string()),
                "args": args,
            }));
            issue_reason = inspect_script_target(&args);
        }
    }

    let status = if is_active_now {
        "active_now"
    } else if issue_reason.is_some() {
        "path_issue"
    } else if configured_entry.is_some() {
        "configured_idle"
    } else {
        "not_configured"
    };

    McpClientStatus {
        id: client_id.to_string(),
        name,
        config_path: path.to_string_lossy().to_string(),
        status: status.to_string(),
        configured_entry,
        issue_reason,
        manual_command,
        manual_snippet,
    }
}

mod commands {
    use super::*;

    #[tauri::command]
    pub(crate) fn get_desktop_diagnostics() -> DesktopDiagnostics {
        let (native_ffmpeg_path, native_ffmpeg_version) = find_native_ffmpeg();
        let hardware_encoders = native_ffmpeg_path
            .as_deref()
            .map(probe_hardware_encoders)
            .unwrap_or_default();
        let recommended_encoder = pick_recommended_encoder(&hardware_encoders);
        let cpu_cores = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(1);

        DesktopDiagnostics {
            platform: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            cpu_cores,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            native_ffmpeg_available: native_ffmpeg_path.is_some(),
            native_ffmpeg_path,
            native_ffmpeg_version,
            hardware_encoders,
            recommended_encoder,
        }
    }

    #[tauri::command]
    pub(crate) fn write_batch_outputs(
        directory: String,
        files: Vec<BatchOutputFile>,
    ) -> Result<BatchWriteResult, String> {
        let target_dir = PathBuf::from(directory.trim());
        if directory.trim().is_empty() {
            return Err("Target directory cannot be empty.".to_string());
        }
        fs::create_dir_all(&target_dir)
            .map_err(|e| format!("Could not create export directory: {e}"))?;

        let mut written_paths = Vec::with_capacity(files.len());
        let mut total_bytes: u64 = 0;

        for file in files {
            let safe_name = validate_safe_filename(&file.filename)?;
            let dest = target_dir.join(&safe_name);
            fs::write(&dest, &file.bytes)
                .map_err(|e| format!("Failed writing {safe_name}: {e}"))?;
            total_bytes += file.bytes.len() as u64;
            written_paths.push(dest.to_string_lossy().to_string());
        }

        Ok(BatchWriteResult {
            written_count: written_paths.len(),
            written_paths,
            total_bytes,
        })
    }

    #[tauri::command]
    pub(crate) fn run_native_ffmpeg(request: NativeFfmpegRequest) -> Result<NativeFfmpegResult, String> {
        let (ffmpeg_path_opt, _) = find_native_ffmpeg();
        let ffmpeg_path = ffmpeg_path_opt
            .ok_or_else(|| "Native ffmpeg executable not found on PATH.".to_string())?;

        let in_ext = validate_safe_extension(&request.input_ext)?;
        let out_ext = validate_safe_extension(&request.output_ext)?;
        validate_ffmpeg_args(&request.args)?;

        let work_dir = unique_temp_dir();
        fs::create_dir_all(&work_dir)
            .map_err(|e| format!("Failed to create temp workspace: {e}"))?;

        let input_path = work_dir.join(format!("input.{in_ext}"));
        let output_path = work_dir.join(format!("output.{out_ext}"));

        let result = (|| -> Result<NativeFfmpegResult, String> {
            fs::write(&input_path, &request.input_bytes)
                .map_err(|e| format!("Failed to stage input media: {e}"))?;

            let input_str = input_path.to_string_lossy().to_string();
            let output_str = output_path.to_string_lossy().to_string();

            let mut final_args: Vec<String> = vec!["-y".to_string(), "-hide_banner".to_string()];
            let has_out_placeholder = request.args.iter().any(|a| a == OUTPUT_PLACEHOLDER);
            for arg in &request.args {
                if arg == INPUT_PLACEHOLDER {
                    final_args.push(input_str.clone());
                } else if arg == OUTPUT_PLACEHOLDER {
                    final_args.push(output_str.clone());
                } else {
                    final_args.push(arg.clone());
                }
            }
            if !has_out_placeholder {
                final_args.push(output_str.clone());
            }

            let start = Instant::now();
            let mut cmd = Command::new(&ffmpeg_path);
            cmd.args(&final_args);
            configure_hidden_command(&mut cmd);

            let output = cmd
                .output()
                .map_err(|e| format!("Failed to invoke native ffmpeg: {e}"))?;
            let elapsed_ms = start.elapsed().as_millis() as u64;
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stderr_lines: Vec<&str> = stderr.lines().collect();
            let start_idx = stderr_lines.len().saturating_sub(24);
            let stderr_tail = stderr_lines[start_idx..].join("\n");

            if !output.status.success() {
                return Err(format!("Native ffmpeg exited with error: {stderr_tail}"));
            }

            let output_bytes = fs::read(&output_path)
                .map_err(|e| format!("Failed to read native ffmpeg output: {e}"))?;

            Ok(NativeFfmpegResult {
                output_bytes,
                elapsed_ms,
                stderr_tail,
            })
        })();

        let _ = fs::remove_dir_all(&work_dir);
        result
    }

    #[tauri::command]
    pub(crate) async fn run_native_ffmpeg_path(
        request: NativeFfmpegPathRequest,
        on_progress: Channel<FfmpegProgressEvent>,
        state: State<'_, FfmpegJobState>,
    ) -> Result<NativeFfmpegPathResult, String> {
        let input_path = validate_local_media_path(&request.input_path, "inputPath")?;
        let output_path = validate_local_media_path(&request.output_path, "outputPath")?;
        if !input_path.is_file() {
            return Err(format!("Input file does not exist: {}", input_path.display()));
        }
        validate_ffmpeg_args(&request.args)?;

        let (ffmpeg_path_opt, _) = find_native_ffmpeg();
        let ffmpeg_path = ffmpeg_path_opt
            .ok_or_else(|| "Native ffmpeg executable not found on PATH.".to_string())?;

        if let Some(parent) = output_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating output directory: {e}"))?;
            }
        }

        let input_str = input_path.to_string_lossy().to_string();
        let output_str = output_path.to_string_lossy().to_string();
        let mut final_args: Vec<String> = vec![
            "-y".to_string(),
            "-hide_banner".to_string(),
            "-nostats".to_string(),
            "-progress".to_string(),
            "pipe:1".to_string(),
        ];

        let has_in_placeholder = request.args.iter().any(|a| a == INPUT_PLACEHOLDER);
        let has_out_placeholder = request.args.iter().any(|a| a == OUTPUT_PLACEHOLDER);
        if !has_in_placeholder {
            final_args.push("-i".to_string());
            final_args.push(input_str.clone());
        }
        for arg in &request.args {
            if arg == INPUT_PLACEHOLDER {
                final_args.push(input_str.clone());
            } else if arg == OUTPUT_PLACEHOLDER {
                final_args.push(output_str.clone());
            } else {
                final_args.push(arg.clone());
            }
        }
        if !has_out_placeholder {
            final_args.push(output_str.clone());
        }

        let command_line = format!(
            "{} {}",
            ffmpeg_path,
            final_args
                .iter()
                .map(|a| if a.contains(' ') { format!("\"{a}\"") } else { a.clone() })
                .collect::<Vec<_>>()
                .join(" ")
        );

        let jobs = state.0.clone();
        let job_id = request.job_id.clone();
        let duration_ms = request.duration_ms;

        tauri::async_runtime::spawn_blocking(move || {
            let start = Instant::now();
            let mut cmd = Command::new(&ffmpeg_path);
            cmd.args(&final_args)
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            configure_hidden_command(&mut cmd);

            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Failed spawning native ffmpeg: {e}"))?;
            let pid = child.id();

            if let Ok(mut map) = jobs.lock() {
                map.insert(job_id.clone(), pid);
            }

            let stderr_handle = child.stderr.take().map(|stderr| {
                thread::spawn(move || {
                    let mut buf = String::new();
                    let _ = BufReader::new(stderr).read_to_string(&mut buf);
                    buf
                })
            });

            if let Some(stdout) = child.stdout.take() {
                let reader = BufReader::new(stdout);
                let mut acc = ProgressAccumulator::default();
                let mut last_emit: Option<Instant> = None;
                for line in reader.lines().map_while(Result::ok) {
                    let is_end = line.trim() == "progress=end";
                    if let Some(evt) = parse_ffmpeg_progress_line(&line, &job_id, duration_ms, &mut acc) {
                        let now = Instant::now();
                        if should_emit_progress(last_emit, now, is_end, PROGRESS_THROTTLE) {
                            last_emit = Some(now);
                            let _ = on_progress.send(evt);
                        }
                    }
                }
            }

            let status = child
                .wait()
                .map_err(|e| format!("Failed waiting for ffmpeg process: {e}"));

            if let Ok(mut map) = jobs.lock() {
                map.remove(&job_id);
            }

            let stderr_raw = stderr_handle
                .and_then(|h| h.join().ok())
                .unwrap_or_default();
            let stderr_lines: Vec<&str> = stderr_raw.lines().collect();
            let start_idx = stderr_lines.len().saturating_sub(24);
            let stderr_tail = stderr_lines[start_idx..].join("\n");

            let exit_status = status?;
            let elapsed_ms = start.elapsed().as_millis() as u64;
            if !exit_status.success() {
                return Err(format!("Native ffmpeg exited with error: {stderr_tail}"));
            }

            let output_bytes_len = fs::metadata(&output_path)
                .map(|m| m.len())
                .map_err(|e| format!("Failed reading output metadata: {e}"))?;

            Ok(NativeFfmpegPathResult {
                output_path: output_str,
                output_bytes_len,
                elapsed_ms,
                command_line,
                stderr_tail,
            })
        })
        .await
        .map_err(|e| format!("FFmpeg task join error: {e}"))?
    }

    #[tauri::command]
    pub(crate) fn cancel_ffmpeg_job(
        job_id: String,
        state: State<'_, FfmpegJobState>,
    ) -> Result<bool, String> {
        let pid_opt = state
            .0
            .lock()
            .map_err(|_| "Job state mutex poisoned.".to_string())?
            .remove(&job_id);
        match pid_opt {
            Some(pid) => {
                terminate_pid(pid)?;
                Ok(true)
            }
            None => Ok(false),
        }
    }

    #[tauri::command]
    pub(crate) fn read_local_directory(
        app: AppHandle,
        dir_path: String,
    ) -> Result<Vec<LocalDirectoryEntry>, String> {
        let dir = validate_local_media_path(&dir_path, "dirPath")?;
        if !dir.is_dir() {
            return Err(format!("Directory does not exist: {}", dir.display()));
        }
        allow_path_in_asset_scope(&app, &dir, true);
        let read = fs::read_dir(&dir)
            .map_err(|e| format!("Failed reading directory {}: {e}", dir.display()))?;

        let mut entries = Vec::new();
        for item in read.flatten() {
            if let Some(entry) = build_local_entry(&item.path()) {
                entries.push(entry);
            }
        }

        entries.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));
        Ok(entries)
    }

    #[tauri::command]
    pub(crate) fn expand_local_paths(
        app: AppHandle,
        paths: Vec<String>,
    ) -> Result<Vec<LocalDirectoryEntry>, String> {
        const MAX_EXPANDED: usize = 500;
        let mut entries = Vec::new();
        let mut seen = HashSet::new();
        for raw in paths {
            let p = validate_local_media_path(&raw, "path")?;
            if p.is_dir() {
                allow_path_in_asset_scope(&app, &p, true);
                if let Ok(read) = fs::read_dir(&p) {
                    for item in read.flatten() {
                        if entries.len() >= MAX_EXPANDED {
                            break;
                        }
                        if let Some(entry) = build_local_entry(&item.path()) {
                            if seen.insert(entry.path.clone()) {
                                entries.push(entry);
                            }
                        }
                    }
                }
            } else if p.is_file() {
                allow_path_in_asset_scope(&app, &p, false);
                if let Some(entry) = build_local_entry(&p) {
                    if seen.insert(entry.path.clone()) {
                        entries.push(entry);
                    }
                }
            }
            if entries.len() >= MAX_EXPANDED {
                break;
            }
        }
        entries.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));
        Ok(entries)
    }

    #[tauri::command]
    pub(crate) fn open_local_path(app: AppHandle, path: String) -> Result<(), String> {
        let target = validate_local_media_path(&path, "path")?;
        if !target.exists() {
            return Err(format!("Path does not exist: {}", target.display()));
        }
        app.opener()
            .open_path(target.to_string_lossy().to_string(), None::<&str>)
            .map_err(|e| format!("Could not open item: {e}"))
    }

    #[tauri::command]
    pub(crate) fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
        let safe_url = validate_https_url(&url)?;
        app.opener()
            .open_url(safe_url, None::<&str>)
            .map_err(|e| format!("Could not open URL: {e}"))
    }

    #[tauri::command]
    pub(crate) fn scrub_exif_file(path: String) -> Result<LocalDirectoryEntry, String> {
        let target = validate_local_media_path(&path, "path")?;
        if !target.is_file() {
            return Err(format!("File does not exist: {}", target.display()));
        }
        let ext = target
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .ok_or_else(|| "File has no extension.".to_string())?;
        let raw = fs::read(&target).map_err(|e| format!("Failed reading file: {e}"))?;
        let cleaned = strip_exif_bytes(&raw, &ext)?;
        if peek_exif_header_bytes(&cleaned, &ext) {
            return Err("Residual EXIF header remained after scrub; original preserved.".to_string());
        }
        let tmp_name = format!(
            ".{}.stator_clean.tmp",
            target
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("media")
        );
        let tmp_path = target.with_file_name(tmp_name);
        fs::write(&tmp_path, &cleaned)
            .map_err(|e| format!("Failed writing scrubbed temp file: {e}"))?;
        if let Err(err) = fs::rename(&tmp_path, &target) {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Failed replacing file atomically: {err}"));
        }
        build_local_entry(&target)
            .ok_or_else(|| "Failed reading updated file metadata.".to_string())
    }

    #[tauri::command]
    pub(crate) fn reveal_in_folder(app: AppHandle, path: String) -> Result<(), String> {
        let target = validate_local_media_path(&path, "path")?;
        app.opener()
            .reveal_item_in_dir(&target)
            .map_err(|e| format!("Could not reveal item: {e}"))
    }

    #[tauri::command]
    pub(crate) fn get_agent_state_dir() -> String {
        resolve_agent_state_dir().to_string_lossy().to_string()
    }

    #[tauri::command]
    pub(crate) fn get_agent_activity() -> Result<AgentActivityPayload, String> {
        let state_dir = resolve_agent_state_dir();
        let sessions = read_live_sessions(&state_dir);

        let mut events: Vec<serde_json::Value> = Vec::new();
        let mut workspaces: HashSet<String> = HashSet::new();
        for s in &sessions {
            if let Some(ws) = &s.workspace_dir {
                if !ws.trim().is_empty() {
                    workspaces.insert(ws.clone());
                }
            }
        }

        let events_path = state_dir.join("events.jsonl");
        if let Ok(raw) = fs::read_to_string(&events_path) {
            let lines: Vec<&str> = raw.lines().filter(|l| !l.trim().is_empty()).collect();
            let start = lines.len().saturating_sub(200);
            for line in lines[start..].iter().rev() {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(line) {
                    if let Some(ws) = val.get("workspaceDir").and_then(|v| v.as_str()) {
                        if !ws.trim().is_empty() {
                            workspaces.insert(ws.to_string());
                        }
                    }
                    events.push(val);
                }
            }
        }

        let mut pending_handoffs = Vec::new();
        for ws in workspaces {
            let pending_path = PathBuf::from(&ws).join(".stator").join("handoff").join("pending.json");
            if let Ok(raw) = fs::read_to_string(&pending_path) {
                if let Ok(pending) = serde_json::from_str::<AgentHandoffPending>(&raw) {
                    pending_handoffs.push(pending);
                }
            }
        }

        Ok(AgentActivityPayload {
            state_dir: state_dir.to_string_lossy().to_string(),
            sessions,
            events,
            pending_handoffs,
        })
    }

    #[tauri::command]
    pub(crate) fn start_agent_watcher(
        app: AppHandle,
        watcher_state: State<'_, AgentWatcherState>,
    ) -> Result<String, String> {
        let state_dir = resolve_agent_state_dir();
        fs::create_dir_all(state_dir.join("sessions"))
            .map_err(|e| format!("Failed creating agent state dir: {e}"))?;

        let mut slot = watcher_state
            .0
            .lock()
            .map_err(|_| "Agent watcher state mutex poisoned.".to_string())?;
        if slot.is_some() {
            return Ok(state_dir.to_string_lossy().to_string());
        }

        let last_emit = Arc::new(Mutex::new(Instant::now() - Duration::from_secs(1)));
        let app_handle = app.clone();
        let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            if res.is_err() {
                return;
            }
            let should_emit = if let Ok(mut last) = last_emit.lock() {
                if last.elapsed() >= Duration::from_millis(180) {
                    *last = Instant::now();
                    true
                } else {
                    false
                }
            } else {
                false
            };
            if should_emit {
                let ts = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                let _ = app_handle.emit("stator:agent-activity", serde_json::json!({ "ts": ts }));
            }
        })
        .map_err(|e| format!("Failed initializing file watcher: {e}"))?;

        watcher
            .watch(&state_dir, RecursiveMode::Recursive)
            .map_err(|e| format!("Failed watching agent state directory: {e}"))?;

        *slot = Some(watcher);
        Ok(state_dir.to_string_lossy().to_string())
    }

    #[tauri::command]
    pub(crate) fn detect_mcp_clients() -> Vec<McpClientStatus> {
        let state_dir = resolve_agent_state_dir();
        let live_sessions = read_live_sessions(&state_dir);
        vec![
            build_client_status("antigravity", &live_sessions),
            build_client_status("claude-code", &live_sessions),
            build_client_status("codex", &live_sessions),
        ]
    }

    #[tauri::command]
    pub(crate) fn connect_mcp_client(
        request: ConnectMcpClientRequest,
    ) -> Result<ConnectMcpClientResponse, String> {
        let script_path = validate_local_media_path(&request.mcp_script_path, "mcpScriptPath")?;
        if !script_path.is_file() {
            return Err(format!(
                "MCP script path does not exist: {}",
                script_path.display()
            ));
        }
        let node_bin = request
            .node_binary
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("node");
        let (_, config_path, kind) = mcp_client_config_path(&request.client_id)?;
        let will_create_file = !config_path.exists();
        let existing = fs::read_to_string(&config_path).ok();
        let script_str = script_path.to_string_lossy().to_string();

        let merged = if kind == "json" {
            merge_json_mcp_config(existing.as_deref(), node_bin, &script_str)?
        } else {
            merge_codex_toml_config(existing.as_deref(), node_bin, &script_str)
        };

        let preview_diff = build_line_diff(existing.as_deref().unwrap_or(""), &merged);
        if request.dry_run {
            return Ok(ConnectMcpClientResponse {
                config_path: config_path.to_string_lossy().to_string(),
                backup_path: None,
                preview_diff,
                will_create_file,
                status: "preview".to_string(),
            });
        }

        let backup_path = write_config_with_backup(&config_path, &merged)?;
        Ok(ConnectMcpClientResponse {
            config_path: config_path.to_string_lossy().to_string(),
            backup_path,
            preview_diff,
            will_create_file,
            status: "connected".to_string(),
        })
    }

    #[tauri::command]
    pub(crate) fn read_agent_handoff(handoff_dir: String) -> Result<AgentHandoffPayload, String> {
        let dir = PathBuf::from(handoff_dir.trim());
        let pending_path = dir.join("pending.json");
        let raw = fs::read_to_string(&pending_path)
            .map_err(|e| format!("Could not read pending.json at {}: {e}", pending_path.display()))?;
        let pending: AgentHandoffPending = serde_json::from_str(&raw)
            .map_err(|e| format!("Invalid pending.json schema: {e}"))?;

        let image_bytes = fs::read(&pending.image_path).ok();
        Ok(AgentHandoffPayload {
            handoff_dir: dir.to_string_lossy().to_string(),
            pending,
            image_bytes,
        })
    }

    #[tauri::command]
    pub(crate) fn complete_agent_handoff(
        request: CompleteHandoffRequest,
    ) -> Result<CompleteHandoffResponse, String> {
        let dir = PathBuf::from(request.handoff_dir.trim());
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Could not create handoff directory: {e}"))?;

        let output_path = match (request.output_filename, request.output_bytes) {
            (Some(name), Some(bytes)) => {
                let safe_name = validate_safe_filename(&name)?;
                let dest = dir.join(&safe_name);
                fs::write(&dest, &bytes)
                    .map_err(|e| format!("Failed writing handoff output {safe_name}: {e}"))?;
                Some(dest.to_string_lossy().to_string())
            }
            _ => None,
        };

        let completed_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs().to_string())
            .unwrap_or_else(|_| "0".to_string());

        let result_payload = AgentHandoffResult {
            schema: "stator.handoff.result.v1".to_string(),
            id: request.id,
            status: "completed".to_string(),
            output_path: output_path.clone(),
            note: request.note,
            completed_at,
        };

        let result_path = dir.join("result.json");
        let json = serde_json::to_string_pretty(&result_payload)
            .map_err(|e| format!("Failed serializing result.json: {e}"))?;
        fs::write(&result_path, json)
            .map_err(|e| format!("Failed writing result.json: {e}"))?;

        Ok(CompleteHandoffResponse {
            result_path: result_path.to_string_lossy().to_string(),
            output_path,
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_state_flags =
        StateFlags::all().difference(StateFlags::VISIBLE | StateFlags::DECORATIONS);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_state_flags)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(FfmpegJobState::default())
        .manage(AgentWatcherState::default())
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                #[cfg(not(target_os = "macos"))]
                {
                    let _ = win.set_decorations(false);
                }
                #[cfg(windows)]
                {
                    let _ = win.set_shadow(true);
                }
                #[cfg(target_os = "macos")]
                {
                    let _ = win.set_title_bar_style(tauri::TitleBarStyle::Overlay);
                }
                // Guaranteed fallback reveal so the app never stays hidden if frontend init fails.
                let fallback_win = win.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_millis(2500));
                    if !fallback_win.is_visible().unwrap_or(true) {
                        let _ = fallback_win.show();
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_desktop_diagnostics,
            commands::write_batch_outputs,
            commands::run_native_ffmpeg,
            commands::run_native_ffmpeg_path,
            commands::cancel_ffmpeg_job,
            commands::read_local_directory,
            commands::expand_local_paths,
            commands::open_local_path,
            commands::open_external_url,
            commands::scrub_exif_file,
            commands::reveal_in_folder,
            commands::get_agent_state_dir,
            commands::get_agent_activity,
            commands::start_agent_watcher,
            commands::detect_mcp_clients,
            commands::connect_mcp_client,
            commands::read_agent_handoff,
            commands::complete_agent_handoff,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Stator Desktop Studio");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_traversal_filenames() {
        assert!(validate_safe_filename("../evil.png").is_err());
        assert!(validate_safe_filename("a/b.png").is_err());
        assert!(validate_safe_filename("a\\b.png").is_err());
        assert!(validate_safe_filename("..").is_err());
        assert!(validate_safe_filename("   ").is_err());
        assert_eq!(
            validate_safe_filename("hero_clean.webp").unwrap(),
            "hero_clean.webp"
        );
    }

    #[test]
    fn validates_https_external_urls() {
        assert_eq!(
            validate_https_url("https://github.com/AYYU945/Stator/releases/latest").unwrap(),
            "https://github.com/AYYU945/Stator/releases/latest"
        );
        assert!(validate_https_url("javascript:alert(1)").is_err());
        assert!(validate_https_url("http://example.com").is_err());
        assert!(validate_https_url("https://example.com/a b").is_err());
        assert!(validate_https_url("https://").is_err());
    }

    #[test]
    fn rejects_path_traversal_and_protocols_in_local_paths() {
        assert!(validate_local_media_path("https://example.com/a.mp4", "input").is_err());
        assert!(validate_local_media_path("../secret.png", "input").is_err());
        assert!(validate_local_media_path("", "input").is_err());
        assert!(validate_local_media_path("sample.mp4", "input").is_ok());
    }

    #[test]
    fn validates_extensions_and_ffmpeg_args() {
        assert_eq!(validate_safe_extension(".MP4").unwrap(), "mp4");
        assert!(validate_safe_extension("../mp4").is_err());
        assert!(validate_safe_extension("").is_err());

        let safe = vec![
            "-i".to_string(),
            INPUT_PLACEHOLDER.to_string(),
            "-c:v".to_string(),
            "libx264".to_string(),
            OUTPUT_PLACEHOLDER.to_string(),
        ];
        assert!(validate_ffmpeg_args(&safe).is_ok());

        let bad_proto = vec!["-i".to_string(), "https://example.com/a.mp4".to_string()];
        assert!(validate_ffmpeg_args(&bad_proto).is_err());

        let bad_trav = vec!["-i".to_string(), "../../etc/passwd".to_string()];
        assert!(validate_ffmpeg_args(&bad_trav).is_err());
    }

    #[test]
    fn parses_ffmpeg_progress_lines() {
        let mut acc = ProgressAccumulator::default();
        assert!(parse_ffmpeg_progress_line("fps=48.5", "job-1", Some(10_000), &mut acc).is_none());
        assert!(parse_ffmpeg_progress_line("speed=2.4x", "job-1", Some(10_000), &mut acc).is_none());
        assert!(parse_ffmpeg_progress_line("out_time_us=5000000", "job-1", Some(10_000), &mut acc).is_none());
        let evt = parse_ffmpeg_progress_line("progress=continue", "job-1", Some(10_000), &mut acc)
            .expect("expected continue event");
        assert_eq!(evt.job_id, "job-1");
        assert!((evt.fps - 48.5).abs() < 0.01);
        assert_eq!(evt.speed, "2.4x");
        assert_eq!(evt.out_time_ms, 5000);
        assert_eq!(evt.percent, Some(50.0));

        let end_evt = parse_ffmpeg_progress_line("progress=end", "job-1", Some(10_000), &mut acc)
            .expect("expected end event");
        assert_eq!(end_evt.percent, Some(100.0));
    }

    #[test]
    fn throttles_progress_events_and_flushes_end() {
        let base = Instant::now();
        let interval = Duration::from_millis(55);
        assert!(should_emit_progress(None, base, false, interval));
        assert!(!should_emit_progress(Some(base), base + Duration::from_millis(20), false, interval));
        assert!(should_emit_progress(Some(base), base + Duration::from_millis(60), false, interval));
        // Final completion event always flushes immediately even inside the throttle window.
        assert!(should_emit_progress(Some(base), base + Duration::from_millis(5), true, interval));
    }

    #[test]
    fn merges_json_mcp_config_without_clobbering_existing_servers() {
        let existing = r#"{
  "mcpServers": {
    "other": { "command": "npx", "args": ["other-mcp"] }
  }
}"#;
        let merged = merge_json_mcp_config(Some(existing), "node", "/repo/dist/mcp.js").unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&merged).unwrap();
        assert_eq!(parsed["mcpServers"]["other"]["command"], "npx");
        assert_eq!(parsed["mcpServers"]["stator"]["command"], "node");
        assert_eq!(parsed["mcpServers"]["stator"]["args"][0], "/repo/dist/mcp.js");
    }

    #[test]
    fn merges_codex_toml_config_and_replaces_existing_stator_block() {
        let existing = r#"model = "o3"

[mcp_servers.other]
command = "npx"
args = ["other"]

[mcp_servers.stator]
command = "node"
args = ["old/mcp.js"]

[profiles.fast]
model = "o4-mini"
"#;
        let merged = merge_codex_toml_config(Some(existing), "node", "C:\\Stator\\mcp.js");
        assert!(merged.contains("[mcp_servers.other]"));
        assert!(merged.contains("[profiles.fast]"));
        assert!(merged.contains("args = [\"C:\\\\Stator\\\\mcp.js\"]"));
        assert!(!merged.contains("old/mcp.js"));
    }

    #[test]
    fn writes_backup_copy_before_replacing_config() {
        let dir = unique_temp_dir();
        fs::create_dir_all(&dir).unwrap();
        let cfg = dir.join("mcp_config.json");
        fs::write(&cfg, "{\"mcpServers\":{}}\n").unwrap();
        let backup = write_config_with_backup(&cfg, "{\"mcpServers\":{\"stator\":{}}}\n").unwrap();
        assert!(backup.is_some());
        let bak_path = PathBuf::from(backup.unwrap());
        assert!(bak_path.exists());
        assert_eq!(fs::read_to_string(&bak_path).unwrap(), "{\"mcpServers\":{}}\n");
        assert!(fs::read_to_string(&cfg).unwrap().contains("stator"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn round_trips_handoff_json() {
        let pending = AgentHandoffPending {
            schema: "stator.handoff.pending.v1".to_string(),
            id: "h-123".to_string(),
            image_path: "sample.png".to_string(),
            workspace_dir: ".".to_string(),
            instruction: "Clean cutout edges".to_string(),
            mode: "bg-remover".to_string(),
            created_at: "1734541200".to_string(),
        };
        let serialized = serde_json::to_string(&pending).unwrap();
        let decoded: AgentHandoffPending = serde_json::from_str(&serialized).unwrap();
        assert_eq!(decoded, pending);

        let res = AgentHandoffResult {
            schema: "stator.handoff.result.v1".to_string(),
            id: "h-123".to_string(),
            status: "completed".to_string(),
            output_path: Some("refined.png".to_string()),
            note: "Edges feathered".to_string(),
            completed_at: "1734541260".to_string(),
        };
        let rjson = serde_json::to_string(&res).unwrap();
        let rdec: AgentHandoffResult = serde_json::from_str(&rjson).unwrap();
        assert_eq!(rdec, res);
    }

    #[test]
    fn strips_exif_from_jpeg_png_and_webp() {
        // JPEG with APP1 Exif segment followed by SOS marker
        let jpeg = vec![
            0xFF, 0xD8,
            0xFF, 0xE1, 0x00, 0x0A, b'E', b'x', b'i', b'f', 0x00, 0x00, 0x11, 0x22,
            0xFF, 0xDA, 0x00, 0x02, 0xAA, 0xFF, 0xD9,
        ];
        assert!(peek_exif_header_bytes(&jpeg, "jpg"));
        let clean_jpeg = strip_exif_bytes(&jpeg, "jpg").unwrap();
        assert!(!peek_exif_header_bytes(&clean_jpeg, "jpg"));
        assert_eq!(&clean_jpeg[0..4], &[0xFF, 0xD8, 0xFF, 0xDA]);

        // PNG with eXIf chunk before IEND
        let mut png = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
        png.extend_from_slice(&4u32.to_be_bytes());
        png.extend_from_slice(b"eXIf");
        png.extend_from_slice(&[1, 2, 3, 4]);
        png.extend_from_slice(&[0, 0, 0, 0]);
        png.extend_from_slice(&0u32.to_be_bytes());
        png.extend_from_slice(b"IEND");
        png.extend_from_slice(&[0, 0, 0, 0]);
        assert!(peek_exif_header_bytes(&png, "png"));
        let clean_png = strip_exif_bytes(&png, "png").unwrap();
        assert!(!peek_exif_header_bytes(&clean_png, "png"));
        assert!(clean_png.windows(4).any(|w| w == b"IEND"));

        // WebP with VP8X EXIF flag and EXIF chunk
        let mut webp = Vec::new();
        webp.extend_from_slice(b"RIFF");
        webp.extend_from_slice(&0u32.to_le_bytes());
        webp.extend_from_slice(b"WEBP");
        webp.extend_from_slice(b"VP8X");
        webp.extend_from_slice(&10u32.to_le_bytes());
        webp.extend_from_slice(&[0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        webp.extend_from_slice(b"EXIF");
        webp.extend_from_slice(&3u32.to_le_bytes());
        webp.extend_from_slice(&[b'A', b'B', b'C', 0]);
        let sz = (webp.len() - 8) as u32;
        webp[4..8].copy_from_slice(&sz.to_le_bytes());
        assert!(peek_exif_header_bytes(&webp, "webp"));
        let clean_webp = strip_exif_bytes(&webp, "webp").unwrap();
        assert!(!peek_exif_header_bytes(&clean_webp, "webp"));
        assert_eq!(clean_webp[20] & 0x08, 0);
        let new_riff_size = u32::from_le_bytes(clean_webp[4..8].try_into().unwrap()) as usize;
        assert_eq!(new_riff_size, clean_webp.len() - 8);
    }
}
