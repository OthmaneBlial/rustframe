//! The prebuilt runtime behind `rustframe run` and every bundle made by `rustframe bundle`.
//!
//! It needs no compiler: the app is read from a path, or from the payload the bundler attached.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    borrow::Cow,
    env, fs,
    io::IsTerminal,
    path::{Path, PathBuf},
    process::ExitCode,
    sync::{Arc, Mutex, RwLock},
    time::{Duration, UNIX_EPOCH},
};

use rustframe::{ConsentDecision, FrontendSecurity, RustFrame};
use rustframe_cli::{
    html_app::{self, HtmlApp, SCHEMA_ASSET},
    payload,
    sheet::{self, SheetContext},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Default)]
struct Options {
    path: Option<PathBuf>,
    yes: bool,
    watch: bool,
    allowed_origins: Vec<String>,
    data_dir: Option<PathBuf>,
    probe: Option<PathBuf>,
    probe_result: bool,
}

/// What the person approved, tied to the exact bytes they approved it for.
#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Consent {
    content_sha256: String,
    network: Vec<String>,
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("rustframe-player: {error}");
            // Someone who double-clicked a bundle has no terminal to read.
            if !std::io::stderr().is_terminal() && env::args_os().len() == 1 {
                rustframe::show_error("This app could not be opened", &error);
            }
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), String> {
    let options = parse_options(env::args().skip(1))?;
    let bundled = bundled_app()?;
    let is_bundle = bundled.is_some();
    let (app, source, key) = match (bundled, &options.path) {
        (Some(app), _) => {
            let key = format!("apps/{}", app.id);
            (app, None, key)
        }
        (None, Some(path)) => {
            let app = HtmlApp::load(path)?;
            let key = format!("run/{}", html_app::data_key(&app.id, path));
            (app, Some(path.clone()), key)
        }
        (None, None) => return Err("usage: rustframe run <file.html | folder>".into()),
    };
    let data_dir = match &options.data_dir {
        Some(directory) => directory.clone(),
        None => dirs::data_local_dir()
            .ok_or("this system has no per-user data folder")?
            .join("RustFrame")
            .join(key),
    };
    fs::create_dir_all(&data_dir)
        .map_err(|error| format!("cannot create '{}': {error}", data_dir.display()))?;
    // Storage identity depends on this path, so it must not vary between launches.
    let data_dir = fs::canonicalize(&data_dir)
        .map_err(|error| format!("cannot open '{}': {error}", data_dir.display()))?;

    let consent_path = data_dir.join("consent.json");
    let previous = fs::read(&consent_path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Consent>(&bytes).ok());
    let approved = previous
        .as_ref()
        .is_some_and(|consent| consent.content_sha256 == app.content_hash);
    if previous.is_some() && !approved && !options.yes {
        // Folders were shared with the earlier version, not with this one.
        match fs::remove_file(data_dir.join(rustframe::FILESYSTEM_GRANTS_FILE_NAME)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                return Err(format!("cannot reset folder access: {error}"));
            }
            _ => {}
        }
    }

    let mut security = FrontendSecurity::local_first()
        .shell(false)
        .allow_window_permissions("main", app.grants());
    if app.permissions.contains(&html_app::Permission::Windows) {
        security = security.allow_window_permissions("window-*", app.grants());
    }
    let mut builder = RustFrame::builder()
        .app_id(&app.id)
        .title(&app.title)
        .size(app.width, app.height)
        .data_dir(&data_dir)
        .web_storage_dir(data_dir.join("web"))
        .document_mode()
        .frontend_security(security);
    if app.database.is_some() {
        builder = builder.embedded_database(SCHEMA_ASSET, [] as [&str; 0]);
    }

    let files = Arc::new(RwLock::new(app.files.clone()));
    let served = Arc::clone(&files);
    let schema = app.database.as_ref().map(Value::to_string);
    builder = builder.asset_source(move |path| {
        if path == SCHEMA_ASSET {
            return schema.clone().map(|schema| Cow::Owned(schema.into_bytes()));
        }
        let path = percent_decode(path);
        let files = served.read().ok()?;
        files.get(&path).map(|bytes| Cow::Owned(bytes.clone()))
    });

    if options.yes {
        builder = builder
            .content_security_policy(html_app::content_security_policy(&options.allowed_origins));
    } else if let Some(consent) = previous.as_ref().filter(|_| approved) {
        builder =
            builder.content_security_policy(html_app::content_security_policy(&consent.network));
    } else {
        let origin = match &source {
            Some(path) => display_origin(path),
            None => "Bundled with RustFrame".to_string(),
        };
        let html = sheet::render(
            &app,
            &SheetContext {
                origin: &origin,
                changed: previous.is_some(),
                previously_allowed: previous.as_ref().map_or(&[], |consent| &consent.network),
            },
        );
        let requested = app
            .network
            .iter()
            .map(|entry| entry.origin.clone())
            .collect::<Vec<_>>();
        let content_sha256 = app.content_hash.clone();
        builder = builder.consent_sheet(html, move |answer| {
            if answer["open"] != true {
                return ConsentDecision::Cancel;
            }
            // Only origins that were on the sheet can be allowed.
            let network = answer["network"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .filter(|origin| requested.iter().any(|known| known == origin))
                .map(ToOwned::to_owned)
                .collect::<Vec<_>>();
            let consent = Consent {
                content_sha256,
                network,
            };
            // If this fails the person is simply asked again next time.
            let _ = fs::write(
                &consent_path,
                serde_json::to_vec_pretty(&consent).unwrap_or_default(),
            );
            ConsentDecision::Open {
                content_security_policy: html_app::content_security_policy(&consent.network),
            }
        });
    }

    if let (true, false, Some(source)) = (options.watch, is_bundle, source) {
        let source = fs::canonicalize(&source).unwrap_or(source);
        // Permissions stay as approved at launch; only the content is refreshed.
        let last = Mutex::new((newest_change(&source), 0_u64));
        builder = builder.live_reload(move || {
            let mut last = last.lock().expect("watch state");
            let newest = newest_change(&source);
            if newest != last.0
                && let Ok(updated) = html_app::read_files(&source)
            {
                *files.write().expect("app files") = updated;
                *last = (newest, last.1 + 1);
            }
            last.1
        });
    }
    if let Some(report) = options.probe {
        builder = builder.launch_probe(
            options.probe_result,
            Duration::from_secs(60),
            move |state| {
                if let Err(error) = fs::write(&report, state.to_string()) {
                    eprintln!("cannot write '{}': {error}", report.display());
                }
            },
        );
    }
    builder.run().map_err(|error| error.to_string())
}

fn parse_options(arguments: impl Iterator<Item = String>) -> Result<Options, String> {
    let mut options = Options::default();
    let mut arguments = arguments.peekable();
    while let Some(argument) = arguments.next() {
        let mut value = |name: &str| {
            arguments
                .next()
                .ok_or_else(|| format!("{name} needs a value"))
        };
        match argument.as_str() {
            "--yes" => options.yes = true,
            "--watch" => options.watch = true,
            "--allow-network" => {
                let origin = value("--allow-network")?;
                options
                    .allowed_origins
                    .push(html_app::parse_origin(&origin).ok_or_else(|| {
                        format!("'{origin}' is not an origin such as https://api.example.com")
                    })?);
            }
            "--data-dir" => options.data_dir = Some(value("--data-dir")?.into()),
            "--probe" => options.probe = Some(value("--probe")?.into()),
            "--probe-result" => options.probe_result = true,
            other if other.starts_with('-') => return Err(format!("unknown option '{other}'")),
            path if options.path.is_none() => options.path = Some(path.into()),
            extra => return Err(format!("unexpected argument '{extra}'")),
        }
    }
    Ok(options)
}

fn bundled_app() -> Result<Option<HtmlApp>, String> {
    let executable = env::current_exe()
        .and_then(fs::canonicalize)
        .map_err(|error| format!("cannot locate this program: {error}"))?;
    if cfg!(target_os = "macos")
        && let Some(contents) = executable.parent().and_then(Path::parent)
    {
        let resource = contents.join("Resources").join(payload::RESOURCE_NAME);
        if resource.is_file() {
            return payload::read(&resource)?
                .map(Some)
                .ok_or_else(|| "the bundled app is damaged".into());
        }
    }
    payload::read(&executable)
}

fn display_origin(path: &Path) -> String {
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    match path.parent().and_then(Path::file_name) {
        Some(folder) => format!("{name} in {}", folder.to_string_lossy()),
        None => name,
    }
}

/// A cheap change stamp: newest modification time and entry count below `root`.
fn newest_change(root: &Path) -> (u128, usize) {
    let mut newest = 0;
    let mut count = 0;
    let mut pending = vec![root.to_path_buf()];
    while let Some(path) = pending.pop() {
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        count += 1;
        let modified = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |elapsed| elapsed.as_nanos());
        newest = newest.max(modified);
        if metadata.is_dir()
            && let Ok(entries) = fs::read_dir(&path)
        {
            pending.extend(entries.flatten().map(|entry| entry.path()).filter(|path| {
                path.file_name().is_some_and(|name| {
                    !name.to_string_lossy().starts_with('.') && name != "node_modules"
                })
            }));
        }
    }
    (newest, count)
}

fn percent_decode(path: &str) -> String {
    let bytes = path.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        let escaped = (bytes[index] == b'%')
            .then(|| path.get(index + 1..index + 3))
            .flatten()
            .and_then(|digits| u8::from_str_radix(digits, 16).ok());
        decoded.push(escaped.unwrap_or(bytes[index]));
        index += if escaped.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn options_reject_unknown_flags_and_bad_origins() {
        let parse = |arguments: &[&str]| parse_options(arguments.iter().map(ToString::to_string));
        let options =
            parse(&["app.html", "--yes", "--allow-network", "https://a.example"]).unwrap();
        assert!(options.yes && options.path.is_some());
        assert_eq!(options.allowed_origins, ["https://a.example"]);
        assert!(parse(&["app.html", "--yolo"]).is_err());
        assert!(parse(&["app.html", "--allow-network", "*"]).is_err());
        assert!(parse(&["a.html", "b.html"]).is_err());
    }

    #[test]
    fn decodes_request_paths() {
        assert_eq!(percent_decode("my%20photo.png"), "my photo.png");
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("%C3%A9.css"), "é.css");
    }
}
