//! HTML files as apps: what they contain, what they ask for, and what they are allowed to do.
//!
//! `rustframe run`, `rustframe bundle` and the prebuilt player all read apps through this module,
//! so the permissions a person sees are the permissions the runtime enforces.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

pub const MANIFEST_TYPE: &str = "application/rustframe+json";
pub const SCHEMA_ASSET: &str = ".rustframe/schema.json";
const MAX_FILES: usize = 5_000;
const MAX_BYTES: u64 = 256 * 1024 * 1024;

const DATABASE_GRANTS: &[&str] = &["db:read", "db:write", "db:backup", "db:restore"];
const READ_GRANTS: &[&str] = &["fs:grants:read", "fs:grants:watch", "dialog:open"];
const WRITE_GRANTS: &[&str] = &["fs:grants:write", "dialog:save"];

/// The optional `<script type="application/rustframe+json">` block in `index.html`.
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Manifest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<f64>,
    #[serde(default)]
    pub permissions: BTreeSet<Permission>,
    /// Origins the app would like to contact. A person still has to switch each one on.
    #[serde(default)]
    pub network: Vec<String>,
    /// Same table format as `data/schema.json`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub database: Option<Value>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
pub enum Permission {
    #[serde(rename = "files:read")]
    FilesRead,
    #[serde(rename = "files:write")]
    FilesWrite,
    #[serde(rename = "clipboard:read")]
    ClipboardRead,
    #[serde(rename = "clipboard:write")]
    ClipboardWrite,
    #[serde(rename = "windows")]
    Windows,
}

impl Permission {
    /// Plain-language title and detail for the permission sheet.
    pub fn describe(self) -> (&'static str, &'static str) {
        match self {
            Self::FilesRead => (
                "Read files and folders you pick",
                "It sees nothing until you choose it in a system dialog.",
            ),
            Self::FilesWrite => (
                "Change files in folders you pick",
                "Only inside a folder you choose, or where you save.",
            ),
            Self::ClipboardRead => (
                "Read the clipboard",
                "It can read whatever you copied last, at any time.",
            ),
            Self::ClipboardWrite => ("Copy to the clipboard", "It can replace what you copied."),
            Self::Windows => (
                "Open more windows",
                "They have the same limits as this one.",
            ),
        }
    }

    fn grants(self) -> Vec<&'static str> {
        match self {
            Self::FilesRead => READ_GRANTS.to_vec(),
            Self::FilesWrite => [READ_GRANTS, WRITE_GRANTS].concat(),
            Self::ClipboardRead => vec!["clipboard:read"],
            Self::ClipboardWrite => vec!["clipboard:write"],
            Self::Windows => vec!["window:create"],
        }
    }
}

/// One origin the app wants to reach, and whether it said so or we found it in the source.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
pub struct NetworkOrigin {
    pub origin: String,
    pub declared: bool,
}

#[derive(Clone, Debug)]
pub struct HtmlApp {
    pub id: String,
    pub title: String,
    pub width: f64,
    pub height: f64,
    pub permissions: BTreeSet<Permission>,
    pub network: Vec<NetworkOrigin>,
    pub database: Option<Value>,
    /// Changes whenever any served byte changes.
    pub content_hash: String,
    pub files: BTreeMap<String, Vec<u8>>,
}

impl HtmlApp {
    /// Loads an `.html` file, or a folder with an `index.html`, fully into memory.
    ///
    /// Everything the app can request comes from this snapshot: a single file cannot see its
    /// neighbours, a folder cannot escape itself, and nothing changes after approval.
    pub fn load(path: &Path) -> Result<Self, String> {
        let path = fs::canonicalize(path)
            .map_err(|error| format!("cannot open '{}': {error}", path.display()))?;
        let name = if path.is_dir() {
            path.file_name()
        } else {
            path.file_stem()
        };
        let name = name
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "app".into());
        Self::from_files(&name, read_files(&path)?)
    }

    /// Builds an app from already loaded files. `name` is used when the page names nothing itself.
    pub fn from_files(name: &str, files: BTreeMap<String, Vec<u8>>) -> Result<Self, String> {
        let html = files
            .get("index.html")
            .ok_or("the app has no index.html")
            .map(|bytes| String::from_utf8_lossy(bytes).into_owned())?;
        let manifest = parse_manifest(&html)?.unwrap_or_default();
        let title = [manifest.title.clone(), element_text(&html, "title")]
            .into_iter()
            .flatten()
            .map(|title| {
                title
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ")
                    .chars()
                    .filter(|character| !character.is_control())
                    .take(80)
                    .collect::<String>()
            })
            .find(|title| !title.is_empty())
            .unwrap_or_else(|| name.to_string());
        let id = match &manifest.id {
            Some(id) if slug(id) == *id => id.clone(),
            Some(id) => {
                return Err(format!(
                    "manifest id '{id}' must use lowercase letters, digits and hyphens, and start with a letter"
                ));
            }
            None => slug(name),
        };
        let mut database = manifest.database.clone();
        if let Some(schema) = &mut database {
            let schema = schema
                .as_object_mut()
                .ok_or("manifest 'database' must be an object with a 'tables' list")?;
            // Tables only grow here, so there is one version and no migration files.
            schema.insert("version".into(), 1.into());
            rustframe::DatabaseSchema::from_json(&Value::Object(schema.clone()).to_string())
                .map_err(|error| format!("manifest 'database' is invalid: {error}"))?;
        }

        let mut network = Vec::<NetworkOrigin>::new();
        for declared in &manifest.network {
            let origin = parse_origin(declared).ok_or_else(|| {
                format!(
                    "manifest network entry '{declared}' must be an https:// origin, or http:// on localhost"
                )
            })?;
            if !network.iter().any(|known| known.origin == origin) {
                network.push(NetworkOrigin {
                    origin,
                    declared: true,
                });
            }
        }
        for (path, bytes) in &files {
            if !is_source(path) {
                continue;
            }
            for origin in loaded_origins(&String::from_utf8_lossy(bytes)) {
                if !network.iter().any(|known| known.origin == origin) {
                    network.push(NetworkOrigin {
                        origin,
                        declared: false,
                    });
                }
            }
        }

        let dimension = |value: Option<f64>, fallback: f64| {
            value
                .filter(|value| value.is_finite())
                .map_or(fallback, |value| value.clamp(240.0, 4_096.0))
        };
        Ok(Self {
            id,
            title,
            width: dimension(manifest.width, 1_080.0),
            height: dimension(manifest.height, 760.0),
            permissions: manifest.permissions,
            network,
            database,
            content_hash: hash_files(&files),
            files,
        })
    }

    /// The native permissions the runtime will enforce for the main window.
    pub fn grants(&self) -> BTreeSet<&'static str> {
        let mut grants = BTreeSet::new();
        if self.database.is_some() {
            grants.extend(DATABASE_GRANTS);
        }
        for permission in &self.permissions {
            grants.extend(permission.grants());
        }
        grants
    }

    pub fn table_names(&self) -> Vec<&str> {
        self.database
            .iter()
            .filter_map(|schema| schema["tables"].as_array())
            .flatten()
            .filter_map(|table| table["name"].as_str())
            .collect()
    }

    /// Everything a person might want to know before opening the file, as JSON.
    pub fn report(&self) -> Value {
        serde_json::json!({
            "id": self.id,
            "title": self.title,
            "contentSha256": self.content_hash,
            "files": self.files.len(),
            "bytes": self.files.values().map(Vec::len).sum::<usize>(),
            "tables": self.table_names(),
            "permissions": self.permissions,
            "nativeGrants": self.grants(),
            "network": { "default": "denied", "requested": self.network },
            "contentSecurityPolicy": content_security_policy(&[]),
        })
    }
}

/// The policy for a hosted document. Only `allowed` origins, chosen by a person, open the network.
pub fn content_security_policy(allowed: &[String]) -> String {
    let mut remote = String::new();
    let mut sockets = String::new();
    // Re-parsing keeps anything but a plain origin out of the header.
    for origin in allowed.iter().filter_map(|origin| parse_origin(origin)) {
        remote.push(' ');
        remote.push_str(&origin);
        sockets.push(' ');
        sockets.push_str(&origin.replacen("http", "ws", 1));
    }
    format!(
        "default-src 'self' data: blob:{remote}; \
         script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:{remote}; \
         style-src 'self' 'unsafe-inline'{remote}; \
         connect-src 'self' data: blob:{remote}{sockets}; \
         worker-src 'self' blob:; frame-src 'none'; object-src 'none'; \
         base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
}

/// Accepts `https://host[:port]`, and `http://` for this computer only. Returns it normalized.
pub fn parse_origin(value: &str) -> Option<String> {
    let value = value.trim().trim_end_matches('/').to_ascii_lowercase();
    let (scheme, authority) = value.split_once("://")?;
    let (host, port) = match authority.split_once(':') {
        Some((host, port)) => (host, Some(port)),
        None => (authority, None),
    };
    let valid_host = !host.is_empty()
        && host.split('.').all(|label| {
            !label.is_empty()
                && label
                    .chars()
                    .all(|character| character.is_ascii_alphanumeric() || character == '-')
        });
    let valid_port = port.is_none_or(|port| port.parse::<u16>().is_ok_and(|port| port != 0));
    let valid_scheme =
        scheme == "https" || (scheme == "http" && matches!(host, "localhost" | "127.0.0.1"));
    (valid_host && valid_port && valid_scheme).then(|| format!("{scheme}://{authority}"))
}

pub fn read_files(path: &Path) -> Result<BTreeMap<String, Vec<u8>>, String> {
    let read = |path: &Path| {
        fs::read(path).map_err(|error| format!("cannot read '{}': {error}", path.display()))
    };
    if !path.is_dir() {
        let is_html = path.extension().is_some_and(|extension| {
            extension.eq_ignore_ascii_case("html") || extension.eq_ignore_ascii_case("htm")
        });
        if !is_html {
            return Err(format!(
                "'{}' is not an .html file or a folder with an index.html",
                path.display()
            ));
        }
        return Ok(BTreeMap::from([("index.html".into(), read(path)?)]));
    }
    if !path.join("index.html").is_file() {
        return Err(format!("'{}' has no index.html", path.display()));
    }

    let mut files = BTreeMap::new();
    let mut total = 0_u64;
    let mut pending = vec![path.to_path_buf()];
    while let Some(directory) = pending.pop() {
        let entries = fs::read_dir(&directory)
            .map_err(|error| format!("cannot read '{}': {error}", directory.display()))?;
        for entry in entries {
            let entry = entry.map_err(|error| format!("cannot read a folder entry: {error}"))?;
            let name = entry.file_name();
            // file_type() does not follow links, so a symlink can never pull in outside files.
            let kind = entry
                .file_type()
                .map_err(|error| format!("cannot inspect '{}': {error}", entry.path().display()))?;
            if name.to_string_lossy().starts_with('.') || name == "node_modules" {
                continue;
            }
            if kind.is_dir() {
                pending.push(entry.path());
            } else if kind.is_file() {
                total += entry.metadata().map(|metadata| metadata.len()).unwrap_or(0);
                if files.len() >= MAX_FILES || total > MAX_BYTES {
                    return Err(format!(
                        "'{}' is too large to run as one app (limit: {MAX_FILES} files, {} MB)",
                        path.display(),
                        MAX_BYTES / 1024 / 1024
                    ));
                }
                let relative = entry
                    .path()
                    .strip_prefix(path)
                    .expect("walked entries stay below the root")
                    .components()
                    .map(|part| part.as_os_str().to_string_lossy().into_owned())
                    .collect::<Vec<_>>()
                    .join("/");
                files.insert(relative, read(&entry.path())?);
            }
        }
    }
    Ok(files)
}

/// Where the player keeps an app's data. Two different files never share a folder, even when
/// they claim the same id.
pub fn data_key(id: &str, path: &Path) -> String {
    let path = fs::canonicalize(path).unwrap_or_else(|_| PathBuf::from(path));
    format!(
        "{id}-{}",
        &hex(&Sha256::digest(path.to_string_lossy().as_bytes()))[..12]
    )
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn hash_files(files: &BTreeMap<String, Vec<u8>>) -> String {
    let mut digest = Sha256::new();
    for (path, bytes) in files {
        digest.update((path.len() as u64).to_le_bytes());
        digest.update(path.as_bytes());
        digest.update((bytes.len() as u64).to_le_bytes());
        digest.update(bytes);
    }
    hex(&digest.finalize())
}

fn slug(value: &str) -> String {
    let mut slug = String::new();
    for character in value.chars() {
        if character.is_ascii_alphanumeric() {
            slug.push(character.to_ascii_lowercase());
        } else if !slug.is_empty() && !slug.ends_with('-') {
            slug.push('-');
        }
        if slug.len() >= 48 {
            break;
        }
    }
    let slug = slug.trim_end_matches('-');
    if slug.starts_with(|character: char| character.is_ascii_lowercase()) {
        slug.to_string()
    } else {
        format!("app-{slug}").trim_end_matches('-').to_string()
    }
}

fn is_source(path: &str) -> bool {
    matches!(
        path.rsplit('.').next(),
        Some("html" | "htm" | "js" | "mjs" | "css")
    )
}

fn parse_manifest(html: &str) -> Result<Option<Manifest>, String> {
    let lower = html.to_ascii_lowercase();
    let mut from = 0;
    while let Some(start) = lower[from..].find("<script").map(|index| index + from) {
        let Some(open_end) = lower[start..].find('>').map(|index| index + start + 1) else {
            break;
        };
        let Some(close) = lower[open_end..]
            .find("</script")
            .map(|index| index + open_end)
        else {
            break;
        };
        if lower[start..open_end].contains(MANIFEST_TYPE) {
            return serde_json::from_str(&html[open_end..close])
                .map(Some)
                .map_err(|error| {
                    format!("the RustFrame manifest in index.html is invalid: {error}")
                });
        }
        from = close;
    }
    Ok(None)
}

fn element_text(html: &str, tag: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let start = lower.find(&format!("<{tag}"))?;
    let open_end = lower[start..].find('>')? + start + 1;
    let close = lower[open_end..].find(&format!("</{tag}"))? + open_end;
    let text = html[open_end..close].trim();
    (!text.is_empty()).then(|| {
        text.replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&amp;", "&")
    })
}

/// Finds origins the source loads from. This only informs the sheet: a missed origin stays
/// blocked by the policy, and a plain link is not a request.
fn loaded_origins(source: &str) -> BTreeSet<String> {
    let lower = source.to_ascii_lowercase();
    let mut origins = BTreeSet::new();
    for scheme in ["https://", "http://", "wss://"] {
        for (index, _) in lower.match_indices(scheme) {
            let rest = &lower[index + scheme.len()..];
            let end = rest
                .find(|character: char| {
                    !(character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | ':'))
                })
                .unwrap_or(rest.len());
            let before = lower[..index].trim_end_matches(['"', '\'', '`', ' ', '(']);
            let opened_tag = before.rfind('<').map_or("", |start| &before[start..]);
            let loads = before.ends_with("src=")
                || (before.ends_with("href=") && opened_tag.starts_with("<link"))
                || [
                    "url",
                    "import",
                    "from",
                    "fetch",
                    "eventsource",
                    "websocket",
                    "importscripts",
                ]
                .iter()
                .any(|call| before.ends_with(call));
            if loads {
                let scheme = if scheme == "wss://" {
                    "https://"
                } else {
                    scheme
                };
                origins.extend(parse_origin(&format!("{scheme}{}", &rest[..end])));
            }
        }
    }
    origins
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(html: &str) -> Result<HtmlApp, String> {
        HtmlApp::from_files(
            "My App (2)",
            BTreeMap::from([("index.html".into(), html.as_bytes().to_vec())]),
        )
    }

    #[test]
    fn plain_html_runs_without_a_manifest_and_gets_nothing() {
        let app = app("<title>Tip &amp; Split</title><h1>hi</h1>").unwrap();
        assert_eq!(
            (app.id.as_str(), app.title.as_str()),
            ("my-app-2", "Tip & Split")
        );
        assert!(app.grants().is_empty());
        assert!(app.network.is_empty());
        assert!(app.database.is_none());
    }

    #[test]
    fn manifest_sets_the_exact_native_grants() {
        let app = app(r#"<script type="application/rustframe+json">
            {"id":"desk","permissions":["files:read"],"database":{"tables":[{"name":"notes","columns":[{"name":"body","type":"text"}]}]}}
            </script>"#)
        .unwrap();
        assert_eq!(app.table_names(), ["notes"]);
        assert_eq!(app.database.as_ref().unwrap()["version"], 1);
        assert_eq!(
            app.grants().into_iter().collect::<Vec<_>>(),
            [
                "db:backup",
                "db:read",
                "db:restore",
                "db:write",
                "dialog:open",
                "fs:grants:read",
                "fs:grants:watch"
            ]
        );
    }

    #[test]
    fn manifest_mistakes_are_errors_not_silent_defaults() {
        for (body, expected) in [
            (
                r#"{"permission":["files:read"]}"#,
                "unknown field `permission`",
            ),
            (r#"{"permissions":["shell"]}"#, "unknown variant `shell`"),
            (
                r#"{"network":["https://*.example.com"]}"#,
                "https:// origin",
            ),
            (r#"{"network":["http://example.com"]}"#, "https:// origin"),
            (r#"{"id":"../evil"}"#, "lowercase letters"),
            (r#"{"database":{"tables":[]}}"#, "at least one table"),
        ] {
            let html = format!("<script type='{MANIFEST_TYPE}'>{body}</script>");
            let error = app(&html).unwrap_err();
            assert!(error.contains(expected), "{body}: {error}");
        }
    }

    #[test]
    fn finds_origins_that_are_loaded_but_ignores_links() {
        let app = app(r#"
            <script src="https://cdn.tailwindcss.com"></script>
            <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
            <a href="https://example.com/about">About</a>
            <svg xmlns="http://www.w3.org/2000/svg"></svg>
            <script>fetch('http://localhost:11434/api/tags'); import("https://esm.sh/react")</script>"#)
        .unwrap();
        let origins = app
            .network
            .iter()
            .map(|entry| entry.origin.as_str())
            .collect::<Vec<_>>();
        assert_eq!(
            origins,
            [
                "http://localhost:11434",
                "https://cdn.tailwindcss.com",
                "https://esm.sh",
                "https://fonts.googleapis.com"
            ]
        );
    }

    #[test]
    fn policy_opens_only_chosen_origins_and_cannot_be_injected() {
        let closed = content_security_policy(&[]);
        assert!(!closed.contains("http"));
        let open = content_security_policy(&[
            "https://api.example.com".into(),
            "https://evil.com; script-src *".into(),
        ]);
        assert!(open.contains(
            "connect-src 'self' data: blob: https://api.example.com wss://api.example.com;"
        ));
        assert!(!open.contains("evil"));
    }

    #[test]
    fn a_file_app_cannot_see_its_neighbours_and_folders_skip_hidden_files_and_links() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::write(root.join("secret.txt"), "secret").unwrap();
        fs::create_dir_all(root.join("site/css")).unwrap();
        fs::write(root.join("site/index.html"), "<title>Site</title>").unwrap();
        fs::write(root.join("site/css/a.css"), "body{}").unwrap();
        fs::write(root.join("site/.env"), "KEY=1").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(root.join("secret.txt"), root.join("site/link.txt")).unwrap();

        let single = HtmlApp::load(&root.join("site/index.html")).unwrap();
        assert_eq!(single.files.keys().collect::<Vec<_>>(), ["index.html"]);
        let folder = HtmlApp::load(&root.join("site")).unwrap();
        assert_eq!(
            folder.files.keys().collect::<Vec<_>>(),
            ["css/a.css", "index.html"]
        );
        assert_ne!(single.content_hash, folder.content_hash);
        assert_ne!(
            data_key("site", &root.join("site")),
            data_key("site", &root.join("site/index.html"))
        );
        assert!(
            HtmlApp::load(&root.join("secret.txt"))
                .unwrap_err()
                .contains("not an .html file")
        );
    }
}
