// InkBeam desktop shell: windows, file access and a few OS integrations for the web UI.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use percent_encoding::percent_decode_str;
use serde::Serialize;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Manager, State, WindowEvent};

/// The PDF currently shown, handed from the presenter window to the audience window as
/// raw bytes (avoids JSON-encoding megabytes and reading a file LaTeX may be rewriting).
#[derive(Default)]
struct SharedDoc(Mutex<Option<(u64, Vec<u8>)>>);

#[derive(Serialize)]
struct FileStat {
    /// Milliseconds since the Unix epoch.
    modified: f64,
    size: u64,
}

/// Video and sound files slides may play (the list in src/core/video.ts).
const MEDIA_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "ogv", "mkv", "avi", "wmv", "asf", "mpg", "mpeg", "flv", "3gp", "mp3", "m4a", "aac", "wav",
    "ogg", "oga", "opus", "flac", "wma",
];

fn is_media(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| MEDIA_EXTENSIONS.iter().any(|m| e.eq_ignore_ascii_case(m)))
}

fn describe(path: &str, e: impl std::fmt::Display) -> String {
    format!("{path}: {e}")
}

fn header(request: &Request<'_>, name: &str) -> Result<String, String> {
    let value = request.headers().get(name).ok_or_else(|| format!("missing {name} header"))?;
    let text = value.to_str().map_err(|e| e.to_string())?;
    percent_decode_str(text).decode_utf8().map(|s| s.into_owned()).map_err(|e| e.to_string())
}

fn raw_body<'a>(request: &'a Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(data) => Ok(data),
        _ => Err("expected binary data".into()),
    }
}

/// Write through a temporary file and rename it over the target, so an interrupted write
/// never leaves a truncated annotation file or PDF behind.
fn atomic_write(path: &Path, data: &[u8]) -> Result<(), String> {
    let shown = path.display().to_string();
    let dir = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let name = path.file_name().ok_or_else(|| describe(&shown, "invalid file name"))?.to_string_lossy();
    let tmp = dir.join(format!(".{name}.inkbeam-tmp"));
    std::fs::write(&tmp, data).map_err(|e| describe(&shown, e))?;
    if let Err(rename_err) = std::fs::rename(&tmp, path) {
        let _ = std::fs::remove_file(&tmp);
        // Some sync clients and viewers refuse a replace but allow writing in place.
        std::fs::write(path, data).map_err(|e| describe(&shown, format!("{e} (replace failed: {rename_err})")))?;
    }
    Ok(())
}

#[tauri::command]
async fn read_file(path: String) -> Result<Response, String> {
    std::fs::read(&path).map(Response::new).map_err(|e| describe(&path, e))
}

#[tauri::command]
async fn write_file(request: Request<'_>) -> Result<(), String> {
    let path = header(&request, "x-path")?;
    atomic_write(Path::new(&path), raw_body(&request)?)
}

/// Text of a file, or None if it does not exist.
#[tauri::command]
async fn read_text_file(path: String) -> Result<Option<String>, String> {
    match std::fs::read(&path) {
        Ok(bytes) => {
            let text = String::from_utf8_lossy(&bytes);
            Ok(Some(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned()))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(describe(&path, e)),
    }
}

#[tauri::command]
async fn write_text_file(path: String, text: String) -> Result<(), String> {
    atomic_write(Path::new(&path), text.as_bytes())
}

#[tauri::command]
async fn file_stat(path: String) -> Option<FileStat> {
    let meta = std::fs::metadata(&path).ok()?;
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs_f64() * 1000.0;
    Some(FileStat { modified, size: meta.len() })
}

/// A PDF passed on the command line ("Open with", drag onto the exe).
#[tauri::command]
fn startup_file() -> Option<String> {
    std::env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .find(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) && p.is_file())
        .map(|p| std::path::absolute(&p).unwrap_or(p).to_string_lossy().into_owned())
}

#[tauri::command]
async fn reveal_in_folder(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", path.replace('/', "\\")))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    {
        let dir = Path::new(&path).parent().map(|p| p.to_path_buf()).unwrap_or_default();
        std::process::Command::new("xdg-open").arg(dir).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Open a web link from a slide, a PDF (one the app wrote, the manual) or a video from a
/// slide with the default program.
#[tauri::command]
async fn open_external(target: String) -> Result<(), String> {
    let lower = target.to_ascii_lowercase();
    let is_link = lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:");
    let file = Path::new(&target);
    let is_pdf = file.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) && file.is_file();
    let is_video = is_media(file) && file.is_file();
    if !is_link && !is_pdf && !is_video {
        return Err(format!("refusing to open {target}"));
    }
    #[cfg(windows)]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32.exe");
        c.arg("url.dll,FileProtocolHandler");
        c
    };
    #[cfg(not(windows))]
    let mut cmd = std::process::Command::new("xdg-open");
    cmd.arg(&target).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

/// Let the windows load a video or sound file named in the slides (asset protocol).
/// Returns its full path, or None when there is no such file.
#[tauri::command]
async fn allow_media(app: tauri::AppHandle, path: String) -> Result<Option<String>, String> {
    let full = std::path::absolute(&path).map_err(|e| describe(&path, e))?;
    if !is_media(&full) || !full.is_file() {
        return Ok(None);
    }
    app.asset_protocol_scope().allow_file(&full).map_err(|e| e.to_string())?;
    Ok(Some(full.to_string_lossy().into_owned()))
}

/// The PDF manual installed with the app, if there is one.
#[tauri::command]
fn manual_path(app: tauri::AppHandle) -> Option<String> {
    let path = app.path().resource_dir().ok()?.join("InkBeam Manual.pdf");
    path.is_file().then(|| plain_path(&path))
}

/// `C:\...` for a canonical `\\?\C:\...` path (the resource folder is one). Windows shell
/// functions, such as the one open_external uses, and people expect the plain form.
fn plain_path(path: &Path) -> String {
    let s = path.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else {
        s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
    }
}

#[tauri::command]
async fn put_shared_doc(request: Request<'_>, shared: State<'_, SharedDoc>) -> Result<(), String> {
    let version: u64 = header(&request, "x-version")?.parse().map_err(|e: std::num::ParseIntError| e.to_string())?;
    let data = raw_body(&request)?.to_vec();
    *shared.0.lock().map_err(|e| e.to_string())? = Some((version, data));
    Ok(())
}

#[tauri::command]
async fn get_shared_doc(version: u64, shared: State<'_, SharedDoc>) -> Result<Response, String> {
    let guard = shared.0.lock().map_err(|e| e.to_string())?;
    match guard.as_ref() {
        Some((v, data)) if *v == version => Ok(Response::new(data.clone())),
        _ => Err("document superseded".into()),
    }
}

fn main() {
    // Keep both webviews on the app's own pages (links open in the browser instead).
    let navigation_guard = tauri::plugin::Builder::<tauri::Wry, ()>::new("navigation-guard")
        .on_navigation(|_, url| matches!(url.host_str(), Some("localhost" | "tauri.localhost")) || url.scheme() == "tauri")
        .build();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(navigation_guard)
        .manage(SharedDoc::default())
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            read_text_file,
            write_text_file,
            file_stat,
            startup_file,
            reveal_in_folder,
            open_external,
            allow_media,
            manual_path,
            put_shared_doc,
            get_shared_doc
        ])
        .on_window_event(|window, event| {
            // Closing the presenter ends the app, audience window included.
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running InkBeam");
}
