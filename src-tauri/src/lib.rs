use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const INPUT_PLACEHOLDER: &str = "__STATOR_INPUT__";
const OUTPUT_PLACEHOLDER: &str = "__STATOR_OUTPUT__";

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

fn configure_hidden_command(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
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

/// Rejects unsafe FFmpeg arguments (protocol URLs, shell meta, or arbitrary host paths).
pub fn validate_ffmpeg_args(args: &[String]) -> Result<(), String> {
    const BLOCKED_PROTOCOLS: &[&str] = &["http://", "https://", "ftp://", "file:", "pipe:", "concat:", "subfile:"];
    for arg in args {
        if arg.contains('\0') {
            return Err("NUL byte rejected in ffmpeg argument.".to_string());
        }
        let lower = arg.to_ascii_lowercase();
        for proto in BLOCKED_PROTOCOLS {
            if lower.contains(proto) {
                return Err(format!("Network or stream protocol rejected in ffmpeg args: {arg}"));
            }
        }
        if arg.contains("..") && (arg.contains('/') || arg.contains('\\')) {
            return Err(format!("Path traversal rejected in ffmpeg argument: {arg}"));
        }
        // Only allow placeholders for absolute/relative host file paths when passed via `-i`
        if arg == INPUT_PLACEHOLDER || arg == OUTPUT_PLACEHOLDER {
            continue;
        }
        let path_candidate = Path::new(arg);
        if path_candidate.is_absolute() && arg != "/dev/null" {
            return Err(format!("Absolute host paths are not permitted in ffmpeg args: {arg}"));
        }
    }
    Ok(())
}

fn find_native_ffmpeg() -> (Option<String>, Option<String>) {
    let candidates: Vec<PathBuf> = {
        let mut list = vec![PathBuf::from("ffmpeg")];
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                list.push(dir.join(if cfg!(target_os = "windows") { "ffmpeg.exe" } else { "ffmpeg" }));
            }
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

fn unique_temp_dir() -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!("stator_native_{}_{}", std::process::id(), nanos))
}

mod commands {
    use super::*;

    #[tauri::command]
    pub(crate) fn get_desktop_diagnostics() -> DesktopDiagnostics {
        let (native_ffmpeg_path, native_ffmpeg_version) = find_native_ffmpeg();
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

        // Always clean up temporary files regardless of success or error
        let _ = fs::remove_dir_all(&work_dir);
        result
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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_desktop_diagnostics,
            commands::write_batch_outputs,
            commands::run_native_ffmpeg,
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
        assert_eq!(validate_safe_filename("hero_clean.webp").unwrap(), "hero_clean.webp");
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
}
