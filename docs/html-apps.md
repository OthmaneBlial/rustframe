# Run and Bundle HTML Files

RustFrame opens an HTML file as a desktop app with its own window, its own SQLite database and no network access. Nothing is compiled, and you do not need Rust.

```bash
rustframe run app.html       # open it
rustframe bundle app.html    # make a standalone app to share
```

Both commands also accept a folder that contains an `index.html`.

## What an app gets by default

| | Default |
|---|---|
| `localStorage`, IndexedDB | Works, saved on disk, private to this app |
| `window.RustFrame.db` (SQLite) | On when the manifest lists tables |
| Your files | Closed, until the manifest asks and you pick something |
| The network | Closed, until you switch a site on |
| Other files next to `app.html` | Invisible. Run the folder if the app needs them |
| Shell commands, camera, microphone, location | Never available |

Before the first launch, RustFrame shows a sheet with what the app can do. It asks again whenever the file's contents change, and it forgets the folders you had shared.

To read that information without opening the app:

```bash
rustframe run app.html --inspect
rustframe run app.html --inspect --json
```

## The manifest

An app that wants more than its own storage says so in one `<script>` block inside `index.html`. Every field is optional.

```html
<script type="application/rustframe+json">
{
  "id": "reading-list",
  "title": "Reading List",
  "width": 960,
  "height": 720,
  "permissions": ["files:read"],
  "network": ["https://api.example.com"],
  "database": {
    "tables": [
      {
        "name": "books",
        "columns": [
          { "name": "title", "type": "text", "required": true },
          { "name": "pages", "type": "integer", "default": 0 },
          { "name": "finished", "type": "boolean", "default": false }
        ]
      }
    ]
  }
}
</script>
```

| Field | Meaning |
|---|---|
| `id` | Lowercase letters, digits and hyphens. A bundle keeps its data under this id |
| `title`, `width`, `height` | The window. The title falls back to `<title>` |
| `permissions` | `files:read`, `files:write`, `clipboard:read`, `clipboard:write`, `windows` |
| `network` | Origins the app would like to reach. Each one starts switched off |
| `database.tables` | Columns are `text`, `integer`, `real`, `boolean` or `json`, with optional `required`, `unique` and `default` |

A mistake in the manifest stops the launch with a message. It never falls back to wider access.

You can add tables and optional columns later: RustFrame adds them to the existing database. Renaming or removing a column is not supported here. For versioned SQL migrations, use a [full project](./getting-started.md).

## Save data

`window.RustFrame.db` is ready before your scripts run. Every record also has `id`, `createdAt` and `updatedAt`.

```js
const { db } = window.RustFrame;

const book = await db.insert("books", { title: "Dune", pages: 412 });
await db.update("books", book.id, { finished: true });
await db.delete("books", book.id);

const open = await db.list("books", {
  filters: [{ field: "finished", op: "eq", value: false }],
  orderBy: [{ field: "createdAt", direction: "desc" }],
  limit: 50,
});
const found = await db.search("books", "dune");

await db.backup();   // asks where to save a copy
await db.restore();  // asks for a copy, checks it, then replaces the data
```

The [API reference](./api-reference.md) lists every method.

## Read files

With `files:read`, the app can open a system dialog. It receives a `grant://` address for what the person picked, never a real path to the rest of the disk.

```js
const file = await RustFrame.dialog.openFile({
  filters: [{ name: "Spreadsheet", extensions: ["csv"] }],
});
if (file) console.log(await RustFrame.fs.readText(file.uri));

const folder = await RustFrame.fs.requestGrant({ kind: "directory", access: "read", persist: true });
const notes = folder && await RustFrame.fs.walk(folder.uri, { recursive: true, extensions: ["md"], limit: 500 });
```

Ordinary downloads work without any permission: a click on `<a download href="blob:…">` opens a save dialog.

## Reach the network

The Content Security Policy blocks every request until a person allows that origin on the sheet. RustFrame also lists sites it finds in the source, such as a script from a CDN, so you can see why an app looks broken offline.

Links to websites do not open, because a link can carry data out too. Show the address as text so people can copy it.

An allowed site can receive anything the app can see. Prefer apps that need none: put the library's code in the file instead of loading it from a CDN.

For scripts and tests:

```bash
rustframe run app.html --yes                                         # no sheet, no network
rustframe run app.html --yes --allow-network https://api.example.com # one origin
```

## Work on an app

```bash
rustframe run app.html --watch
```

The window reloads when the file changes. Permissions stay as they were at launch.

## Share an app

`rustframe bundle app.html` writes to `dist/`. Bundles are for the system you build on.

| System | You get | The other person sees |
|---|---|---|
| macOS | `Name.app` and `Name.zip` | It is not notarized. They open it once from System Settings > Privacy & Security |
| Windows | `name.exe` | It is not signed, so SmartScreen asks first. Needs WebView2, included in Windows 11 |
| Linux | one executable | Needs WebKitGTK 4.1 |

The permission sheet still appears the first time they open it. To remove the system warnings, sign the result with your own certificate. See [Signing and notarization](./signing-and-notarization.md).

On macOS, `--icon icon.png` sets the app icon.

## Where data lives

| | Folder |
|---|---|
| macOS | `~/Library/Application Support/RustFrame/` |
| Windows | `%LOCALAPPDATA%\RustFrame\` |
| Linux | `~/.local/share/RustFrame/` |

`run` keeps a folder for each file location, so two files with the same name never share data. Moving a file therefore starts it with empty data: use `db.backup()` first, or pass `--data-dir`. Bundles use their `id`.

On macOS 13 and older, `localStorage` lasts for one session. The SQLite database is kept on every version.

## How fast it opens

The median of ten launches in a row, from starting the command to the first painted frame, was 0.34 seconds on Linux, 0.54 on macOS and 0.61 on Windows. These are GitHub's shared machines at commit `cb9464d`, with permission already given. The first launch after installing can be slower. [The benchmarks page](https://othmaneblial.github.io/rustframe/benchmarks.html#launch-title) has every sample and the script.

## Have an AI assistant write it

Give the assistant the rules first. In Claude Code, Codex or another tool that reads skills, copy [`skills/rustframe-html-app`](https://github.com/OthmaneBlial/rustframe/tree/main/skills/rustframe-html-app) into its skills folder. In any other chat, paste this and fill in the last line:

```text
Write a desktop app as one HTML file for RustFrame. First read https://othmaneblial.github.io/rustframe/llms.txt and follow it. If you cannot open links, tell me and I will paste it.
Keep all CSS and JavaScript in the file: the app has no network. Save data with window.RustFrame.db. Ask for file access only if the app needs it.
Give me the complete file, then tell me what it can access and why.
The app:
```

Save the answer as `app.html`, check it with `rustframe run app.html --inspect`, and open it. Reading the sheet before you allow anything matters more when you did not write the code.

## Example apps

Each one is a single file in [`examples/html`](https://github.com/OthmaneBlial/rustframe/tree/main/examples/html).

| File | What it does | Asks for |
|---|---|---|
| `sift.html` | Filters, sorts and counts large CSV files | Reading and saving files you pick |
| `recall.html` | Flashcards that come back just before you forget them | Reading files you pick |
| `daylog.html` | Tracks time by project and exports CSV | Saving files you pick |
| `pocket.html` | Monthly spending with limits by category | Nothing |
| `marginalia.html` | Reads a folder of Markdown and keeps notes in the margin | Reading files you pick |

## When to use a full project instead

`rustframe new` creates a Vite project with TypeScript types, migrations, named shell commands, file associations and signed installers. It needs Rust and Node.js. Start with an HTML file, and move when you need one of those.
