const $ = id => document.getElementById(id);
const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };

// Copy buttons
for (const button of document.querySelectorAll("[data-copy], [data-copy-from]")) button.addEventListener("click", async () => {
  const source = button.dataset.copyFrom && $(button.dataset.copyFrom);
  const text = button.dataset.copy ?? (source.querySelector("code") ?? source).textContent;
  const label = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; } catch { button.textContent = "Select and copy"; }
  setTimeout(() => { button.textContent = label; }, 1800);
});

// Install tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
const choose = tab => { for (const other of tabs) { const on = other === tab; other.setAttribute("aria-selected", on); other.tabIndex = on ? 0 : -1; $(other.getAttribute("aria-controls")).hidden = !on; } };
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => choose(tab));
  tab.addEventListener("keydown", event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(index + step + tabs.length) % tabs.length]; choose(next); next.focus();
  });
});
if (/Win/.test(navigator.userAgent)) choose($("tab-windows"));

// Playground: the same questions as the desktop sheet, then the app in a closed frame.
const PERMISSIONS = {
  "files:read": ["Read files and folders you pick", "It sees nothing until you choose it in a system dialog."],
  "files:write": ["Change files in folders you pick", "Only inside a folder you choose, or where you save."],
  "clipboard:read": ["Read the clipboard", "It can read whatever you copied last, at any time."],
  "clipboard:write": ["Copy to the clipboard", "It can replace what you copied."],
  "windows": ["Open more windows", "They have the same limits as this one."],
};
const FIELDS = ["id", "title", "width", "height", "permissions", "network", "database"];
const origin = value => { try { const url = new URL(value); return url.protocol === "https:" ? url.origin : null; } catch { return null; } };

function inspect(html) {
  const page = new DOMParser().parseFromString(html, "text/html");
  const node = page.querySelector('script[type="application/rustframe+json"]');
  let manifest = {};
  if (node) {
    try { manifest = JSON.parse(node.textContent); } catch (error) { throw new Error(`The manifest is not valid JSON. ${error.message}`); }
    for (const key of Object.keys(manifest)) if (!FIELDS.includes(key)) throw new Error(`The manifest has an unknown field: ${key}`);
    for (const name of manifest.permissions ?? []) if (!PERMISSIONS[name]) throw new Error(`The manifest asks for an unknown permission: ${name}`);
  }
  const network = new Map();
  for (const value of manifest.network ?? []) { if (!origin(value)) throw new Error(`The manifest network entry ${value} must be an https:// address`); network.set(origin(value), "Requested by the app"); }
  for (const found of html.matchAll(/(?:src=|url\(|import\(?|from|fetch\()\s*["'`]?(https:\/\/[a-z0-9.:-]+)/gi)) if (origin(found[1]) && !network.has(origin(found[1]))) network.set(origin(found[1]), "Found in its code");
  for (const link of page.querySelectorAll('link[href^="https://"]')) if (!network.has(origin(link.href))) network.set(origin(link.href), "Found in its code");
  return { title: manifest.title || page.title || "This app", permissions: manifest.permissions ?? [], tables: (manifest.database?.tables ?? []).map(table => table.name), network };
}

const row = (kind, title, detail) => { const item = make("li", kind, title); if (detail) item.append(make("small", "", detail)); return item; };
const list = (heading, rows) => { const items = make("ul"); items.append(...rows); return [make("h4", "", heading), items]; };

function ask() {
  const html = $("code").value, sheet = $("ask");
  $("screen").querySelector("iframe")?.remove(); $("stop").hidden = true; sheet.hidden = false;
  let app;
  try { app = inspect(html); } catch (error) {
    $("window-title").textContent = "Not opened";
    const wrong = make("div", "wrong"); wrong.append(make("h3", "", "This file cannot open"), make("p", "", error.message)); sheet.replaceChildren(wrong);
    return;
  }
  $("window-title").textContent = app.title;
  const can = [app.tables.length ? row("yes", "Keep its own SQLite database", `On this computer: ${app.tables.join(", ")}.`) : row("yes", "Remember things in its own storage", "Private to this app. No other app can read it."), ...app.permissions.map(name => row("yes", ...PERMISSIONS[name]))];
  const cannot = [...(app.network.size ? [] : [row("no", "Use the internet", "It asked for no site, and all are blocked.")]), row("no", app.permissions.some(name => name.startsWith("files")) ? "See any file you have not picked" : "Open your files"), row("no", "Run programs, or use your camera or microphone")];
  const parts = [make("h3", "", `Open ${app.title}?`), ...list("This app can", can), ...list("It cannot", cannot)];
  if (app.network.size) {
    parts.push(make("h4", "", "Internet: off unless you allow it"));
    for (const [site, why] of app.network) { const label = make("label"), text = make("span", "", site.replace("https://", "")), box = make("input"); text.append(make("small", "", why)); box.type = "checkbox"; box.value = site; label.append(text, box); parts.push(label); }
  }
  const open = make("button", "", "Open app"); open.type = "button"; open.addEventListener("click", () => run(html, [...sheet.querySelectorAll("input:checked")].map(box => box.value)));
  sheet.replaceChildren(...parts, open);
}

let bridge;
async function run(html, allowed) {
  bridge ??= fetch("playground-bridge.js").then(response => response.text());
  const remote = allowed.map(site => ` ${site}`).join("");
  const policy = `default-src data: blob:${remote}; script-src 'unsafe-inline' 'unsafe-eval' blob:${remote}; style-src 'unsafe-inline'${remote}; connect-src data: blob:${remote}; worker-src blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const head = `<meta http-equiv="Content-Security-Policy" content="${policy}"><script>${await bridge}<\/script>`;
  const frame = make("iframe");
  frame.title = "The running app"; frame.setAttribute("sandbox", "allow-scripts allow-forms allow-downloads");
  // Before anything the app wrote, so its own markup cannot run ahead of the policy.
  frame.srcdoc = `<!doctype html>${head}${html.replace(/^\s*<!doctype[^>]*>/i, "")}`;
  $("ask").hidden = true; $("stop").hidden = false; $("screen").append(frame); frame.focus({ preventScroll: true });
}
$("stop").addEventListener("click", ask);

let typing;
$("code").addEventListener("input", () => { mark(); clearTimeout(typing); typing = setTimeout(ask, 350); });
const mark = name => { for (const button of document.querySelectorAll("[data-file]")) button.setAttribute("aria-pressed", button.dataset.file === name); };
async function load(name) {
  try { const response = await fetch(`examples/apps/${name}.html`); if (!response.ok) throw new Error(); $("code").value = await response.text(); $("code").scrollTop = 0; mark(name); ask(); }
  catch { $("ask").replaceChildren(make("p", "", "The example did not load. Paste your own HTML on the left instead.")); }
}
for (const button of document.querySelectorAll("[data-file]")) button.addEventListener("click", () => load(button.dataset.file));
$("own").addEventListener("change", async event => { const [file] = event.target.files; if (!file) return; $("code").value = await file.text(); mark(); ask(); });
load("pocket");
