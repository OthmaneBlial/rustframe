---
name: rustframe-html-app
description: Write a desktop app as one HTML file that RustFrame runs in a native window with a private SQLite database, files the user picks, and no network. Use when someone wants a local, offline or private desktop tool, mentions RustFrame, or wants to turn an HTML file into an app.
---

# Write a RustFrame HTML app

Produce one `.html` file with its CSS and JavaScript inline. The person opens it with `rustframe run app.html` and shares it with `rustframe bundle app.html`. No build step, no Rust, no npm.

## Rules

1. **Keep everything in the file.** The network is closed, so a CDN script, web font, remote image or `fetch` fails. Write the code yourself or paste a small library into the file. Use system fonts, inline SVG and `data:` images.
2. **Put one manifest in `<head>`.** Leave out what the app does not use. An unknown field stops the launch.
3. **Ask for the least.** No `permissions` unless the app opens or saves the person's files, uses the clipboard from code, or opens more windows. No `network` unless the person asked for an online service.
4. **Save in `RustFrame.db`,** and await every call. Use `localStorage` only for small preferences.
5. **Put user text in the page with `textContent`,** never `innerHTML`.
6. **Do not use `alert`, `confirm`, `prompt` or links to websites.** Use `<dialog>`, and show an address as text.
7. **Handle the empty state, a cancelled picker (`null`) and a rejected call.** Show a message the person can act on.
8. **Make it usable:** labels on every control, visible focus, keyboard access, contrast of at least 4.5:1, and a layout that survives a narrow window.

## Manifest

```html
<script type="application/rustframe+json">
{
  "id": "reading-list",
  "title": "Reading List",
  "width": 960,
  "height": 720,
  "permissions": ["files:read"],
  "database": { "tables": [{
    "name": "books",
    "columns": [
      { "name": "title", "type": "text", "required": true },
      { "name": "pages", "type": "integer", "default": 0 },
      { "name": "finished", "type": "boolean", "default": false }
    ]
  }] }
}
</script>
```

- `id`: lowercase letters, digits and hyphens. Never change it later: a bundle finds its data by this id.
- `permissions`: `files:read`, `files:write`, `clipboard:read`, `clipboard:write`, `windows`.
- `network`: exact `https://` origins. Each stays off until the person switches it on.
- Column types: `text`, `integer`, `real`, `boolean`, `json`. Options: `required`, `unique`, `default`.
- Do not declare `id`, `createdAt` or `updatedAt`. Every record already has them.
- Later versions may add tables and optional columns. They must not rename or remove any.

## API

`window.RustFrame` exists before your scripts run.

```js
const { db, dialog, fs } = window.RustFrame;

const book = await db.insert("books", { title: "Dune", pages: 412 }); // returns the record
await db.update("books", book.id, { finished: true });
await db.delete("books", book.id);
await db.get("books", 1);                                             // record or null
await db.list("books", {
  filters: [{ field: "pages", op: "gte", value: 100 }], // eq ne lt lte gt gte like in
  orderBy: [{ field: "createdAt", direction: "desc" }],
  limit: 50, offset: 0,
});
await db.count("books");
await db.search("books", "dune");
await db.batch([{ operation: "insert", table: "books", record: { title: "Emma" } }]); // all or nothing
await db.backup();   // asks where to save a copy
await db.restore();  // asks for a copy, then replaces the data

// files:read
const file = await dialog.openFile({ filters: [{ name: "Table", extensions: ["csv"] }] }); // or null
const text = file && await fs.readText(file.uri);
const folder = await fs.requestGrant({ kind: "directory", access: "read", persist: true }); // or null
const pages = folder && await fs.walk(folder.uri, { recursive: true, extensions: ["md"], limit: 500 });
await fs.listGrants(); // folders kept from earlier launches

// files:write
await dialog.saveText({ defaultName: "books.csv", contents: text });
```

A file arrives as a `grant://` address in `uri`, plus its `name`. There are no real paths.

## Check your work

```bash
rustframe run app.html --inspect   # prints what the app asks for, without opening it
rustframe run app.html --watch     # opens it and reloads on every save
```

Fix anything `--inspect` reports. If it lists a site you did not intend, the file still points at the network.

Finish by telling the person the command to open the app, what it can access and why, and that `rustframe bundle app.html` makes a copy for people who do not have RustFrame.

Complete examples: https://github.com/OthmaneBlial/rustframe/tree/main/examples/html
