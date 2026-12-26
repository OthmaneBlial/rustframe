<div align="center">

# RustFrame

**Any HTML file, a real desktop app.**

```bash
rustframe run app.html
```

![Typing rustframe run app.html, reading the permission sheet, then using the app in its own macOS window](docs/launch/media/demo.gif)

[Watch the one-minute film](https://othmaneblial.github.io/rustframe/#film) · [Website and live playground](https://othmaneblial.github.io/rustframe/) · [Guide](docs/html-apps.md) · [Examples](examples/html) · [Threat model](docs/threat-model.md)

[![CI](https://github.com/OthmaneBlial/rustframe/actions/workflows/ci.yml/badge.svg)](https://github.com/OthmaneBlial/rustframe/actions/workflows/ci.yml) [![HTML apps](https://github.com/OthmaneBlial/rustframe/actions/workflows/html-apps.yml/badge.svg)](https://github.com/OthmaneBlial/rustframe/actions/workflows/html-apps.yml) [![Security](https://github.com/OthmaneBlial/rustframe/actions/workflows/security.yml/badge.svg)](https://github.com/OthmaneBlial/rustframe/actions/workflows/security.yml) [![License](https://img.shields.io/badge/license-MIT-6e7681)](LICENSE)

</div>

You asked an assistant for a small tool and got one HTML file. RustFrame gives that file a home: its own window, a SQLite database on your disk, access to the files you pick, and no network. Before it runs, you see what it can touch.

- **Nothing to build.** The window is ready-made. You do not need Rust or Node.js. It opens in [about half a second](https://othmaneblial.github.io/rustframe/benchmarks.html#launch-title).
- **Data that stays.** `window.RustFrame.db` is SQLite. `localStorage` is saved too.
- **Closed by default.** No network and no files until you say yes. The answer is tied to the file: if it changes, RustFrame asks again.
- **Easy to pass on.** `rustframe bundle app.html` makes an app that runs without RustFrame.

## Install

macOS and Linux:

```bash
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/OthmaneBlial/rustframe/releases/latest/download/rustframe-cli-installer.sh | sh
```

Windows:

```powershell
powershell -ExecutionPolicy Bypass -c "irm https://github.com/OthmaneBlial/rustframe/releases/latest/download/rustframe-cli-installer.ps1 | iex"
```

Linux also needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Debian and Ubuntu). Archives and checksums are on the [releases page](https://github.com/OthmaneBlial/rustframe/releases/latest).

Then try an example:

```bash
curl -LO https://raw.githubusercontent.com/OthmaneBlial/rustframe/main/examples/html/pocket.html
rustframe run pocket.html
```

## Write an app

An ordinary page already works. To use a database or files, say so in the file:

```html
<!doctype html>
<title>Reading list</title>
<script type="application/rustframe+json">
{
  "id": "reading-list",
  "database": { "tables": [{ "name": "books", "columns": [{ "name": "title", "type": "text", "required": true }] }] }
}
</script>
<form><input name="title" aria-label="Title" required><button>Add</button></form>
<ul></ul>
<script>
  const { db } = window.RustFrame;
  const draw = async () => document.querySelector("ul").replaceChildren(
    ...(await db.list("books")).map(book => Object.assign(document.createElement("li"), { textContent: book.title })));
  document.querySelector("form").onsubmit = async event => {
    event.preventDefault();
    await db.insert("books", { title: event.target.title.value });
    event.target.reset();
    draw();
  };
  draw();
</script>
```

`rustframe run app.html --watch` reloads on every save. `--inspect` prints what a file asks for without opening it. The [guide](docs/html-apps.md) covers files, the network and backups.

**Prefer to describe it?** Give your assistant [the skill](skills/rustframe-html-app/SKILL.md), or paste [this prompt](docs/html-apps.md#have-an-ai-assistant-write-it).

## Five examples, one file each

| | |
|---|---|
| [![Marginalia](site/assets/screenshots/native/marginalia.webp)](examples/html/marginalia.html) | [![Sift](site/assets/screenshots/native/sift.webp)](examples/html/sift.html) |
| **Marginalia** reads a folder of Markdown and keeps notes in the margin | **Sift** filters and counts CSV files too big for a spreadsheet |
| [![Pocket](site/assets/screenshots/native/pocket.webp)](examples/html/pocket.html) | [![Daylog](site/assets/screenshots/native/daylog.webp)](examples/html/daylog.html) |
| **Pocket** tracks monthly spending and asks for no access at all | **Daylog** tracks billable hours and exports a CSV |
| [![Recall](site/assets/screenshots/native/recall.webp)](examples/html/recall.html) | [![The permission sheet](site/assets/screenshots/native/sheet.webp)](docs/html-apps.md) |
| **Recall** brings flashcards back just before you forget them | The sheet you see before any of them runs |

## Share an app

```bash
rustframe bundle app.html
```

| System | You get | On first launch |
|---|---|---|
| macOS | `Name.app` and a zip | Not notarized: allow it once in System Settings |
| Windows | One `.exe` | Not signed: SmartScreen asks first |
| Linux | One executable | Needs WebKitGTK 4.1 |

Bundles are made for the system you run the command on. Sign them with your own certificate to remove the warnings.

## How it compares

| | You start with | The network | Saving data | Other people need | Pick it when |
|---|---|---|---|---|---|
| **RustFrame** | An HTML file | Off. The user can switch on a site | SQLite, built in | Nothing extra on macOS and Windows 11. WebKitGTK on Linux | You have a file and want an app to keep or send |
| [Capsule](https://withcapsule.app) | An HTML file | Off | SQLite, inside the document | Capsule, or a browser | App and data should travel as one document |
| [Pake](https://pake.run) | A website address | On | Whatever the site does | Nothing extra | You want an existing website in its own window |
| [Tauri](https://tauri.app) | A project with a Rust side | The developer decides | A SQL plugin | Nothing extra | You need native features, mobile, or a mature ecosystem |
| [Electron](https://www.electronjs.org) | A Node.js project | The developer decides | A library you choose | Nothing extra. The app carries Chromium | It must look identical everywhere |
| [Electrobun](https://electrobun.dev) | A TypeScript project | The developer decides | A library you choose | Nothing extra | You want a TypeScript backend |
| [Deno desktop](https://docs.deno.com/runtime/desktop/) | A Deno project or script | The developer decides | A library you choose | Nothing extra | You already have a Deno or Next.js app |

Checked on 26 December 2026.

## What to know first

- RustFrame is young: version 0.2, one maintainer. The API may change before 1.0.
- A site you allow can receive anything the app can see. Leave sites off for files you did not write.
- The window is your system's browser engine, so its bugs are out of our hands. The [threat model](docs/threat-model.md) says what is and is not covered.
- RustFrame collects no telemetry.

## Bigger projects

`rustframe new` creates a Vite project with TypeScript types generated from your schema, SQL migrations, permissions per window, file associations and native installers (DMG, MSI, NSIS, AppImage, deb). This path needs Rust 1.92 and Node.js 20.

```bash
rustframe new my-tool --template react-ts --package-manager npm
cd my-tool && npm install && rustframe dev
```

[Research Desk](apps/research-desk) is a complete application built this way. Start with [Getting started](docs/getting-started.md), or read [all the guides](docs/README.md).

## Contributing

Bug reports with the HTML file attached are the most useful thing you can send. See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for anything sensitive. If RustFrame saved you an afternoon, a star helps other people find it.
