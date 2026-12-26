//! The permission sheet shown before any app code runs.

use crate::html_app::HtmlApp;

const TEMPLATE: &str = include_str!("../templates/sheet.html");

pub struct SheetContext<'a> {
    /// File or bundle the app came from.
    pub origin: &'a str,
    /// The person approved an earlier version of this file.
    pub changed: bool,
    /// Origins that were switched on last time.
    pub previously_allowed: &'a [String],
}

pub fn render(app: &HtmlApp, context: &SheetContext<'_>) -> String {
    let mut can = Vec::new();
    let tables = app.table_names();
    if tables.is_empty() {
        can.push(row(
            "yes",
            "Remember things in its own storage",
            "Private to this app. No other app can read it.",
        ));
    } else {
        can.push(row(
            "yes",
            "Keep its own SQLite database",
            &format!("On this computer: {}.", tables.join(", ")),
        ));
    }
    for permission in &app.permissions {
        let (title, detail) = permission.describe();
        can.push(row("yes", title, detail));
    }

    let mut cannot = Vec::new();
    if app.network.is_empty() {
        cannot.push(row(
            "no",
            "Use the internet",
            "It asked for no site, and all are blocked.",
        ));
    }
    if app.grants().contains("fs:grants:read") {
        cannot.push(row("no", "See any file you have not picked", ""));
    } else {
        cannot.push(row("no", "Open your files", ""));
    }
    cannot.push(row(
        "no",
        "Run programs, or use your camera or microphone",
        "",
    ));

    let network = if app.network.is_empty() {
        String::new()
    } else {
        let hosts = app
            .network
            .iter()
            .map(|entry| {
                let checked = if context.previously_allowed.contains(&entry.origin) {
                    " checked"
                } else {
                    ""
                };
                let source = if entry.declared {
                    "Requested by the app"
                } else {
                    "Found in its code"
                };
                format!(
                    "<label class=\"host\"><span><b>{}</b><small>{source}</small></span>\
                     <input type=\"checkbox\" role=\"switch\" value=\"{}\"{checked}></label>",
                    escape(entry.origin.trim_start_matches("https://")),
                    escape(&entry.origin),
                )
            })
            .collect::<String>();
        format!(
            "<section><h2>Internet: off unless you allow it</h2>{hosts}\
             <p class=\"note\">A site you allow can receive anything this app can see. \
             Parts of the app may not work while a site is off.</p></section>"
        )
    };

    let monogram = app
        .title
        .chars()
        .find(|character| character.is_alphanumeric())
        .map(|character| character.to_uppercase().to_string())
        .unwrap_or_else(|| "#".into());
    let changed = if context.changed {
        "<p class=\"changed\" role=\"status\">This file has changed since you last opened it.</p>"
    } else {
        ""
    };
    // One pass, so text that came from the app is never scanned for placeholders.
    let mut html = String::with_capacity(TEMPLATE.len() + 2_048);
    let mut rest = TEMPLATE;
    while let Some((before, after)) = rest.split_once("{{") {
        let (name, after) = after.split_once("}}").expect("closed placeholder");
        html.push_str(before);
        match name {
            "title" => html.push_str(&escape(&app.title)),
            "monogram" => html.push_str(&escape(&monogram)),
            "origin" => html.push_str(&escape(context.origin)),
            "changed" => html.push_str(changed),
            "can" => html.push_str(&can.concat()),
            "cannot" => html.push_str(&cannot.concat()),
            "network" => html.push_str(&network),
            "nonce" => html.push_str(&app.content_hash[..32]),
            other => unreachable!("unknown sheet placeholder {other}"),
        }
        rest = after;
    }
    html.push_str(rest);
    html
}

fn row(kind: &str, title: &str, detail: &str) -> String {
    let detail = if detail.is_empty() {
        String::new()
    } else {
        format!("<small>{}</small>", escape(detail))
    };
    format!(
        "<li class=\"{kind}\"><span><b>{}</b>{detail}</span></li>",
        escape(title)
    )
}

fn escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn app_text_cannot_become_markup_or_placeholders() {
        let html = r#"<script type="application/rustframe+json">
            {"title":"{{can}}<img src=x onerror=alert(1)>","network":["https://api.example.com"]}</script>"#;
        let app =
            HtmlApp::from_files("x", BTreeMap::from([("index.html".into(), html.into())])).unwrap();
        let sheet = render(
            &app,
            &SheetContext {
                origin: "<b>evil</b>.html",
                changed: true,
                previously_allowed: &[],
            },
        );
        assert!(!sheet.contains("<img"));
        assert!(!sheet.contains("<b>evil"));
        assert!(sheet.contains("{{can}}&lt;img"));
        assert!(sheet.contains("has changed since"));
        assert!(
            sheet.contains("value=\"https://api.example.com\">"),
            "origins start switched off"
        );
    }
}
