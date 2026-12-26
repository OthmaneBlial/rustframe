// A stand-in for window.RustFrame inside the playground's sandboxed frame.
// Data lives in memory and files come from the browser's own pickers. The desktop app uses the real thing.
(() => {
  let manifest = {};
  const readManifest = () => {
    const node = document.querySelector('script[type="application/rustframe+json"]');
    try { manifest = JSON.parse(node?.textContent ?? "{}"); } catch { manifest = {}; }
    return manifest;
  };
  const fail = (code, message) => Object.assign(new Error(message), { name: "RustFrameError", code });
  const need = permission => {
    if (!(readManifest().permissions ?? []).includes(permission)) throw fail("permission_denied", `The manifest does not ask for ${permission}`);
  };
  const tables = new Map(), listeners = new Set(), picked = new Map();
  const table = name => {
    const schema = readManifest().database?.tables?.find(entry => entry.name === name);
    if (!schema) throw fail("invalid_parameter", `Unknown table '${name}'`);
    if (!tables.has(name)) tables.set(name, { next: 1, rows: [] });
    return { schema, store: tables.get(name) };
  };
  const clean = (schema, record) => {
    for (const key of Object.keys(record)) if (!schema.columns.some(column => column.name === key)) throw fail("invalid_parameter", `Unknown column '${key}'`);
    return structuredClone(record);
  };
  const operators = { eq: (a, b) => a === b, ne: (a, b) => a !== b, lt: (a, b) => a < b, lte: (a, b) => a <= b, gt: (a, b) => a > b, gte: (a, b) => a >= b, in: (a, b) => b.includes(a),
    like: (a, b) => new RegExp(`^${String(b).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "is").test(a) };
  const query = (rows, { filters = [], orderBy = [], limit, offset = 0 } = {}) => {
    const found = rows.filter(row => filters.every(({ field, op = "eq", value }) => operators[op](row[field], value)));
    found.sort((a, b) => { for (const { field, direction } of orderBy) { if (a[field] === b[field]) continue; return (a[field] > b[field] ? 1 : -1) * (direction === "desc" ? -1 : 1); } return 0; });
    return structuredClone(found.slice(offset, limit === undefined ? undefined : offset + limit));
  };
  const changed = (name, operation, id) => { for (const listener of listeners) listener({ tables: [name], operations: [operation], recordIds: [id], sourceWindowId: "main" }); };
  const db = {
    async info() { return { appId: readManifest().id ?? "playground", dataDir: "memory", databasePath: "memory", schemaVersion: 1, tables: (readManifest().database?.tables ?? []).map(entry => entry.name) }; },
    async get(name, id) { return query(table(name).store.rows, { filters: [{ field: "id", value: id }] })[0] ?? null; },
    async list(name, options) { return query(table(name).store.rows, options); },
    async count(name, options) { return query(table(name).store.rows, options).length; },
    async search(name, term, options) { return query(table(name).store.rows.filter(row => Object.values(row).some(value => String(value).toLowerCase().includes(term.toLowerCase()))), options); },
    async insert(name, record) {
      const { schema, store } = table(name), now = new Date().toISOString(), row = { id: store.next, createdAt: now, updatedAt: now };
      const values = clean(schema, record);
      for (const column of schema.columns) {
        row[column.name] = values[column.name] ?? column.default ?? null;
        if (column.required && row[column.name] === null) throw fail("invalid_parameter", `'${column.name}' is required`);
        if (column.unique && store.rows.some(other => other[column.name] === row[column.name])) throw fail("invalid_parameter", `'${column.name}' must be unique`);
      }
      store.next += 1; store.rows.push(row); changed(name, "insert", row.id);
      return structuredClone(row);
    },
    async update(name, id, patch) {
      const { schema, store } = table(name), row = store.rows.find(entry => entry.id === id);
      if (!row) throw fail("not_found", `No record ${id} in '${name}'`);
      Object.assign(row, clean(schema, patch), { updatedAt: new Date().toISOString() }); changed(name, "update", id);
      return structuredClone(row);
    },
    async delete(name, id) {
      const { store } = table(name), at = store.rows.findIndex(entry => entry.id === id);
      if (at >= 0) { store.rows.splice(at, 1); changed(name, "delete", id); }
      return at >= 0;
    },
    async batch(operations) {
      const before = structuredClone([...tables]), out = [];
      try { for (const step of operations) out.push(await db[step.operation](step.table, ...(step.operation === "insert" ? [step.record] : step.operation === "update" ? [step.id, step.patch] : [step.id]))); } catch (error) { tables.clear(); for (const [key, value] of before) tables.set(key, value); throw error; }
      return out;
    },
    async backup() { throw fail("unsupported", "Backups work in the desktop app"); },
    async restore() { throw fail("unsupported", "Backups work in the desktop app"); },
  };
  const choose = options => new Promise(done => {
    const input = Object.assign(document.createElement("input"), { type: "file", ...options });
    input.onchange = () => done([...input.files]); input.oncancel = () => done([]); input.click();
  });
  const grant = file => { const uri = `grant://${picked.size + 1}/${file.name}`; picked.set(uri, file); return { id: String(picked.size), uri, name: file.name, kind: "file", access: "read", persistent: false, isFile: true, isDir: false, size: file.size }; };
  const accept = options => (options?.filters ?? []).flatMap(filter => filter.extensions).map(extension => `.${extension}`).join(",");
  const save = (name, blob) => { const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name }); link.click(); return { id: "saved", uri: `grant://saved/${name}`, name, kind: "file", access: "read", persistent: false }; };
  const fs = {
    async readText(uri) { need("files:read"); const file = picked.get(uri); if (!file) throw fail("permission_denied", "That file was not picked"); return file.text(); },
    async requestGrant() { need("files:read"); const files = await choose({ webkitdirectory: true }); if (!files.length) return null; const id = `folder-${picked.size}`; picked.set(`grant://${id}`, files); return { id, uri: `grant://${id}`, name: id, kind: "directory", access: "read", persistent: false }; },
    async walk(uri, { extensions, limit = Infinity } = {}) { need("files:read"); return (picked.get(uri) ?? []).filter(file => !extensions || extensions.includes(file.name.split(".").pop().toLowerCase())).slice(0, limit).map(grant); },
    async listGrants() { return []; },
    async revokeGrant() { return true; },
  };
  const subscribe = () => () => {};
  const memory = new Map();
  try { void window.localStorage; } catch {
    const storage = { getItem: key => memory.get(String(key)) ?? null, setItem: (key, value) => void memory.set(String(key), String(value)), removeItem: key => void memory.delete(String(key)), clear: () => memory.clear(), key: index => [...memory.keys()][index] ?? null, get length() { return memory.size; } };
    for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { value: storage });
  }
  window.RustFrame = {
    db, fs,
    dialog: {
      async openFile(options) { need("files:read"); const [file] = await choose({ accept: accept(options) }); return file ? grant(file) : null; },
      async openFiles(options) { need("files:read"); return (await choose({ accept: accept(options), multiple: true })).map(grant); },
      openDirectory: () => fs.requestGrant(),
      async saveText({ defaultName = "file.txt", contents }) { need("files:write"); return save(defaultName, new Blob([contents])); },
      async saveBinary({ defaultName = "file", base64 }) { need("files:write"); return save(defaultName, new Blob([Uint8Array.from(atob(base64), letter => letter.charCodeAt(0))])); },
    },
    clipboard: { async readText() { need("clipboard:read"); return navigator.clipboard.readText(); }, async writeText(text) { need("clipboard:write"); return navigator.clipboard.writeText(text); } },
    events: { onDatabaseChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }, onFileDrop: subscribe, onFilesystemChange: subscribe, onRestore: subscribe },
    app: { openedFiles: () => [], onOpenFiles: subscribe },
    window: { id: "main", route: "/", isPrimary: true, async setTitle() {}, async close() {}, async minimize() {}, async maximize() {} },
    security: { model: "local-first", database: true, filesystem: true, shell: false },
  };
})();
