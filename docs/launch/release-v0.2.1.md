**Any HTML file, a real desktop app.**

```bash
rustframe run app.html
```

![Typing rustframe run app.html, reading the permission sheet, then using the app in its own macOS window](https://raw.githubusercontent.com/OthmaneBlial/rustframe/main/docs/launch/media/demo.gif)

[Watch the one-minute film](https://othmaneblial.github.io/rustframe/#film).

You no longer need Rust, Node.js or a project to use RustFrame. Give it one HTML file, or a folder, and it opens in a native window with a SQLite database of its own. The network and your files stay closed until you say yes.

### New

- **`rustframe run app.html`** opens a file in a ready-made window. A sheet shows what the app can touch before any of its code runs, and comes back if the file changes. `--watch` reloads on save. `--inspect` prints the facts without opening anything.
- **`rustframe bundle app.html`** makes an app other people can open without RustFrame: an `.app` and zip on macOS, one executable on Windows and Linux.
- **Five example apps**, each a single file: [a CSV explorer, flashcards, a time tracker, a budget and a Markdown reader](https://github.com/OthmaneBlial/rustframe/tree/main/examples/html).
- **A skill, a prompt and [llms.txt](https://othmaneblial.github.io/rustframe/llms.txt)** so an AI assistant writes apps that work the first time.
- **[A playground](https://othmaneblial.github.io/rustframe/#try)** on the site: paste HTML, see what it asks for, run it in a closed frame.

The median of ten launches was 0.34 s on Linux, 0.54 s on macOS and 0.61 s on Windows, on GitHub's machines. [Samples and script](https://othmaneblial.github.io/rustframe/benchmarks.html).

### Install

macOS and Linux:

```bash
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/OthmaneBlial/rustframe/releases/latest/download/rustframe-cli-installer.sh | sh
```

Windows:

```powershell
powershell -ExecutionPolicy Bypass -c "irm https://github.com/OthmaneBlial/rustframe/releases/latest/download/rustframe-cli-installer.ps1 | iex"
```

Linux needs WebKitGTK 4.1. Windows needs WebView2, which Windows 11 includes.

### If you use `rustframe new`

Your projects keep working. New ones carry the frontend API with them, so creating an app no longer depends on npm or crates.io publications. TypeScript starters now pass `npm run typecheck`. Building from source needs Rust 1.92.

### Security

App windows can no longer navigate away from the app's own pages, and native calls from anywhere else are refused. If you ship an app made with an earlier release candidate, rebuild it. In HTML apps on Windows, hosts you did not allow no longer resolve at all, because WebView2 can send a request before a navigation is cancelled.

### Know before you install

- The downloads are not signed with paid certificates. macOS and Windows may warn you the first time.
- This is version 0.2 with one maintainer. The API may change before 1.0.
- `rustframe-api` is not on npm yet, and crates.io has an older candidate. Nothing above needs them.

Every file has a SHA-256 checksum in `sha256.sum` and a GitHub build attestation. Check one with `gh attestation verify <file> --repo OthmaneBlial/rustframe`.

**Full changelog:** [CHANGELOG.md](https://github.com/OthmaneBlial/rustframe/blob/main/CHANGELOG.md)
