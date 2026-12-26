//! `rustframe run` and `rustframe bundle`: hand an HTML app to the prebuilt player.

use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};

use rustframe_cli::{
    html_app::{self, HtmlApp},
    payload,
};

use crate::{
    CliResult,
    command::{BundleArgs, RunArgs},
};

const PLAYER: &str = "rustframe-player";

pub fn run(args: &RunArgs) -> CliResult<()> {
    // Loading here first means mistakes are explained in the terminal, not in a dead window.
    let app = load(&args.path)?;
    if args.inspect {
        if args.json {
            println!("{:#}", app.report());
        } else {
            print!("{}", describe(&app));
        }
        return Ok(());
    }

    let mut command = Command::new(player_path()?);
    command.arg(&args.path);
    if args.yes {
        command.arg("--yes");
    }
    if args.watch {
        command.arg("--watch");
    }
    for origin in &args.allow_network {
        command.args(["--allow-network", origin]);
    }
    if let Some(directory) = &args.data_dir {
        command.arg("--data-dir").arg(directory);
    }
    if let Some(report) = &args.probe {
        command.arg("--probe").arg(report);
    }
    if args.probe_result {
        command.arg("--probe-result");
    }
    let status = command
        .status()
        .map_err(|error| format!("could not start the RustFrame player: {error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("the app window ended with {status}"))
    }
}

pub fn bundle(args: &BundleArgs) -> CliResult<()> {
    let app = load(&args.path)?;
    let player = player_path()?;
    fs::create_dir_all(&args.out)
        .map_err(|error| format!("cannot create '{}': {error}", args.out.display()))?;
    let artifact = if cfg!(target_os = "macos") {
        macos_bundle(&app, &player, args)?
    } else {
        single_executable(&app, &player, &args.out)?
    };

    println!("Bundled {} -> {}", app.title, artifact.display());
    let size = fs::metadata(&artifact).map_or(0, |metadata| metadata.len());
    println!(
        "  {:.1} MB. The person who receives it does not need RustFrame.",
        size as f64 / 1_048_576.0
    );
    println!("  {}", recipient_note());
    Ok(())
}

fn load(path: &Path) -> CliResult<HtmlApp> {
    if path.join("rustframe.json").is_file() {
        return Err(format!(
            "'{}' is a RustFrame project. Use `rustframe dev` and `rustframe package`, or point at its built folder.",
            path.display()
        ));
    }
    HtmlApp::load(path)
}

fn player_path() -> CliResult<PathBuf> {
    let executable = env::current_exe()
        .and_then(fs::canonicalize)
        .map_err(|error| format!("cannot locate the rustframe command: {error}"))?;
    let player = executable.with_file_name(format!("{PLAYER}{}", env::consts::EXE_SUFFIX));
    if player.is_file() {
        Ok(player)
    } else {
        Err(format!(
            "'{}' is missing. Reinstall RustFrame so both programs are in the same folder.",
            player.display()
        ))
    }
}

fn describe(app: &HtmlApp) -> String {
    use std::fmt::Write;

    let mut text = format!("{} ({})\n", app.title, app.id);
    let _ = writeln!(text, "  sha256    {}", app.content_hash);
    let tables = app.table_names();
    let _ = writeln!(
        text,
        "  database  {}",
        if tables.is_empty() {
            "none".into()
        } else {
            tables.join(", ")
        }
    );
    if app.permissions.is_empty() {
        text.push_str("  access    nothing outside its own storage\n");
    }
    for permission in &app.permissions {
        let _ = writeln!(text, "  access    {}", permission.describe().0);
    }
    if app.network.is_empty() {
        text.push_str("  network   blocked, and it asks for no site\n");
    }
    for entry in &app.network {
        let source = if entry.declared {
            "requested"
        } else {
            "found in its code"
        };
        let _ = writeln!(
            text,
            "  network   {} ({source}, blocked until you allow it)",
            entry.origin
        );
    }
    text
}

fn recipient_note() -> &'static str {
    if cfg!(target_os = "macos") {
        "It is not notarized: on another Mac, open it once from System Settings > Privacy & Security."
    } else if cfg!(target_os = "windows") {
        "It is not signed: Windows SmartScreen asks before the first launch."
    } else {
        "It needs WebKitGTK 4.1, which most desktop distributions already include."
    }
}

fn single_executable(app: &HtmlApp, player: &Path, out: &Path) -> CliResult<PathBuf> {
    let destination = out.join(format!("{}{}", app.id, env::consts::EXE_SUFFIX));
    let mut program =
        fs::read(player).map_err(|error| format!("cannot read '{}': {error}", player.display()))?;
    program.extend(payload::encode(app));
    fs::write(&destination, program)
        .map_err(|error| format!("cannot write '{}': {error}", destination.display()))?;
    let permissions = fs::metadata(player)
        .map_err(|error| format!("cannot read '{}': {error}", player.display()))?
        .permissions();
    fs::set_permissions(&destination, permissions)
        .map_err(|error| format!("cannot mark '{}' runnable: {error}", destination.display()))?;
    Ok(destination)
}

/// Builds `<Title>.app` and a zip that keeps its signature, and returns the zip.
fn macos_bundle(app: &HtmlApp, player: &Path, args: &BundleArgs) -> CliResult<PathBuf> {
    let name = file_name(&app.title);
    let bundle = args.out.join(format!("{name}.app"));
    if bundle.exists() {
        // Only replace something this command made.
        if !bundle
            .join("Contents/Resources")
            .join(payload::RESOURCE_NAME)
            .is_file()
        {
            return Err(format!(
                "'{}' already exists and is not a RustFrame bundle",
                bundle.display()
            ));
        }
        fs::remove_dir_all(&bundle)
            .map_err(|error| format!("cannot replace '{}': {error}", bundle.display()))?;
    }
    let contents = bundle.join("Contents");
    let write = |path: PathBuf, bytes: &[u8]| {
        fs::write(&path, bytes)
            .map_err(|error| format!("cannot write '{}': {error}", path.display()))
    };
    for folder in ["MacOS", "Resources"] {
        fs::create_dir_all(contents.join(folder))
            .map_err(|error| format!("cannot create '{}': {error}", contents.display()))?;
    }
    crate::copy_with_permissions(player, &contents.join("MacOS").join(&app.id))?;
    write(
        contents.join("Resources").join(payload::RESOURCE_NAME),
        &payload::encode(app),
    )?;
    write(
        contents.join("Resources/icon.icns"),
        &icns(&render_icon(app, args.icon.as_deref())?),
    )?;
    write(contents.join("Info.plist"), info_plist(app).as_bytes())?;

    run_tool(
        Command::new("codesign")
            .args(["--force", "--sign", "-"])
            .arg(&bundle),
    )?;
    let archive = args.out.join(format!("{name}.zip"));
    run_tool(
        Command::new("ditto")
            .args(["-c", "-k", "--keepParent"])
            .arg(&bundle)
            .arg(&archive),
    )?;
    Ok(archive)
}

fn run_tool(command: &mut Command) -> CliResult<()> {
    let name = command.get_program().to_string_lossy().into_owned();
    let output = command
        .output()
        .map_err(|error| format!("could not run {name}: {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "{name} failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

fn file_name(title: &str) -> String {
    let name = title
        .chars()
        .map(|character| {
            if character.is_control() || r#"/\:*?"<>|"#.contains(character) {
                '-'
            } else {
                character
            }
        })
        .collect::<String>();
    // A leading dot would hide the bundle, or escape the output folder.
    let name = name.trim().trim_start_matches('.').trim();
    if name.is_empty() {
        "App".into()
    } else {
        name.into()
    }
}

fn info_plist(app: &HtmlApp) -> String {
    let title = app
        .title
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    let id = &app.id;
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDisplayName</key><string>{title}</string>
<key>CFBundleName</key><string>{title}</string>
<key>CFBundleExecutable</key><string>{id}</string>
<key>CFBundleIdentifier</key><string>dev.rustframe.app.{id}</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
"#
    )
}

/// Renders `source` (PNG or SVG), or a mark coloured from the app id, to a 512 px PNG.
fn render_icon(app: &HtmlApp, source: Option<&Path>) -> CliResult<Vec<u8>> {
    let svg = match source {
        Some(path) => {
            let bytes = fs::read(path)
                .map_err(|error| format!("cannot read icon '{}': {error}", path.display()))?;
            if bytes.starts_with(b"\x89PNG") {
                return Ok(bytes);
            }
            bytes
        }
        None => {
            let hue = app.id.bytes().fold(0_u32, |hue, byte| {
                hue.wrapping_mul(31).wrapping_add(u32::from(byte))
            }) % 360;
            format!(
                r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect x="50" y="50" width="412" height="412" rx="92" fill="hsl({hue},45%,30%)"/><path d="M156 156h200v64H220v136h-64z" fill="#f4f1e8"/><rect x="276" y="276" width="80" height="80" rx="10" fill="hsl({hue},70%,72%)"/></svg>"##
            )
            .into_bytes()
        }
    };
    let fail = |error: String| format!("cannot draw the app icon: {error}");
    let tree = resvg::usvg::Tree::from_data(&svg, &resvg::usvg::Options::default())
        .map_err(|error| fail(error.to_string()))?;
    let size = tree.size();
    let scale = (512.0 / size.width()).min(512.0 / size.height());
    let mut pixmap =
        resvg::tiny_skia::Pixmap::new(512, 512).ok_or_else(|| fail("no canvas".into()))?;
    resvg::render(
        &tree,
        resvg::tiny_skia::Transform::from_scale(scale, scale),
        &mut pixmap.as_mut(),
    );
    pixmap.encode_png().map_err(|error| fail(error.to_string()))
}

/// An `.icns` file is a list of tagged images; modern macOS reads PNG data in the `ic09` slot.
fn icns(png: &[u8]) -> Vec<u8> {
    let mut icns = b"icns".to_vec();
    icns.extend((png.len() as u32 + 16).to_be_bytes());
    icns.extend(b"ic09");
    icns.extend((png.len() as u32 + 8).to_be_bytes());
    icns.extend(png);
    icns
}

/// Kept next to the CLI so `run --allow-network` fails before a window opens.
pub fn parse_origin(value: &str) -> Result<String, String> {
    html_app::parse_origin(value)
        .ok_or_else(|| "expected an origin such as https://api.example.com".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundle_names_stay_inside_the_output_folder() {
        assert_eq!(file_name("Notes: 2026/Q1"), "Notes- 2026-Q1");
        assert_eq!(file_name("../../etc"), "-..-etc");
        assert_eq!(file_name(" .. "), "App");
    }

    #[test]
    fn a_single_executable_carries_its_app() {
        let temp = tempfile::tempdir().unwrap();
        let page = temp.path().join("Tip Split.html");
        fs::write(&page, "<title>Tip Split</title>").unwrap();
        let player = temp.path().join("player");
        fs::write(&player, b"program").unwrap();
        let app = HtmlApp::load(&page).unwrap();

        let bundled = single_executable(&app, &player, temp.path()).unwrap();
        assert!(fs::read(&bundled).unwrap().starts_with(b"program"));
        let loaded = payload::read(&bundled).unwrap().unwrap();
        assert_eq!(loaded.content_hash, app.content_hash);
        assert!(icns(&render_icon(&app, None).unwrap()).starts_with(b"icns"));
    }
}
