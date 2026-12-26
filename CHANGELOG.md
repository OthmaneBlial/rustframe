# Changelog

All notable RustFrame changes are documented here. RustFrame follows [Semantic Versioning](https://semver.org/), with coordinated versions for `rustframe-runtime`, `rustframe-cli`, `rustframe-api`, and manifest schema compatibility.

## [Unreleased]

## [0.2.2] - 2026-12-26

### Fixed

- `rustframe new --install` works on Windows, where npm, pnpm and yarn are `.cmd` files.

## [0.2.1] - 2026-12-26

0.2.0 was tagged but never published: GitHub had retired the macOS image its Apple Silicon build used.

RustFrame now runs any HTML file as a desktop app, with nothing to compile. Vite projects made with `rustframe new` keep working as before.

### Added

- `rustframe run app.html` opens an HTML file or folder in a native window from a prebuilt player. It needs no Rust, Node.js or build step, saves data in SQLite, and keeps files and the network closed.
- A permission sheet appears before any app code runs. It returns when the file changes. `--inspect` prints the same facts without opening the app.
- `rustframe bundle app.html` makes a standalone app: an ad-hoc signed `.app` and zip on macOS, or one executable on Windows and Linux.
- Runtime builder methods for hosts of external HTML: `asset_source`, `document_mode`, `consent_sheet`, `web_storage_dir` and `live_reload`.
- macOS apps have a standard menu, so copy, paste, undo and quit shortcuts work.
- CI opens real windows on macOS, Windows and Linux to test persistence, denied access and bundles.
- `rustframe doctor` names the Linux display session, and the JSON report adds `host.displaySession`.
- Five example apps in `examples/html`, each a single HTML file.
- A skill, a prompt and `llms.txt` that teach AI assistants to write valid apps.
- `scripts/verify_standalone.mjs` builds every starter outside the repository and times each step.

### Changed

- New projects carry the frontend API in `vendor/rustframe-api` and take the runtime from the matching GitHub tag, so creating an app no longer depends on npm or crates.io publications.
- Rust 1.92 is now required to build from source. Updated `wry` to 0.58, `tao` to 0.38 and `rusqlite` to 0.44.
- On Wayland, windows open through XWayland instead of failing.

### Security

- Windows can no longer navigate away from the app's own origin, and native calls from any other origin are ignored. In HTML apps, hosts that were not allowed no longer resolve.
- Resolved all open npm and Cargo advisories that have a fix.

### Fixed

- AppImage packaging works again with current `appimagetool`, which refuses the file mode `cargo-packager` uses.
- HTML app windows stay hidden until their page has loaded, so a blank window no longer shows first.
- TypeScript starters include a `tsconfig.json` and pass `npm run typecheck`; generated table types now satisfy the frontend API.
- The Svelte starter uses the Svelte 5 `mount` API.
- Missing restore inputs fail without creating empty SQLite files; backup and restore sources open read-only.
- Research Desk limits the archive and search results to the active workspace without deleting other workspaces' records, and keeps the selected document within the visible results.
- Search retains keyboard focus while asynchronous native results update the workbench.
- Reader windows use explicit `reader-<document-id>` identifiers matching their declared permissions; reopening the same reader focuses its existing window.
- The workbench masthead uses a compact title so the first-run controls remain visible on laptop screens.
- The public quickstart check installs only released files and tests `run`, `bundle` and a full project on three systems.

## [0.1.0-rc.4] - 2026-09-08

### Changed

- Updated the coordinated runtime, CLI, API and Research Desk metadata to `0.1.0-rc.4`.
- Refreshed the supported desktop dependencies (`wry`, `rfd`) and Research Desk build toolchain (`vite` 8.2.2).
- Completed the `sha2` 0.11 compatibility migration and kept the release surfaces aligned with the candidate.

### Validation

- Main CI, native package smoke, dependency security, CodeQL and OpenSSF Scorecard passed for the merged dependency refresh.

## [0.1.0-rc.3] - 2026-09-08

### Added

- A narrated 3-minute explainer deliverable with English and French caption tracks, a poster, an edit receipt, and a real native Research Desk workflow chapter.
- Local provenance documentation for the explainer and its honest public-media gate.

### Changed

- Coordinated runtime, CLI, API, and Research Desk metadata to `0.1.0-rc.3`.
- Updated README, site, generated API references, starter output, and release links to the new candidate.

## [0.1.0-rc.2] - 2026-08-28

### Changed

- Moved the public manifest schema to the durable GitHub Pages URL and taught `rustframe migrate` to replace the retired `rustframe.dev` URL.
- Made prebuilt release binaries the primary documented CLI installation path.
- Rebuilt the product site, documentation browser, and showcase around a responsive local-workbench visual system with self-hosted fonts and optimized WebP proof media.
- Reworked the native runtime around explicit local ownership, observable development startup, background database and filesystem work, and one-instance document routing.
- Made Research Desk indexing incremental and benchmarkable while adding cancellation, recoverable errors, FTS5 search, review organization, synchronized readers, and portable exports.

### Added

- CI checks that compile TypeScript documentation examples, verify local links, and keep published docs and schemas synchronized.
- A cross-platform public-artifact smoke workflow that exercises the registry-only quickstart after a release is published.
- An interactive least-privilege policy explorer, accessible installation tabs, keyboard-safe mobile navigation, and task-filterable mirrored documentation.
- Canonical metadata, structured data, social previews, sitemap, robots policy, `llms.txt`, and an automated site contract covering local links, image budgets, headings, and metadata.
- A schema-to-TypeScript workbench whose golden fixture is checked against the Rust CLI, including a locally generated runnable starter ZIP.
- Generated frontend API and manifest references, full-text documentation search, RC version visibility, previous/next navigation, troubleshooting, and workflow-shaped guides.
- Playwright desktop/mobile journeys and a Lighthouse CI gate requiring 95+ category scores, LCP at or below 2.5 seconds, and CLS at or below 0.1.
- Capability inspection and deny-expansion checks, portable JSON/JSONL/CSV export, redacted diagnostics, and transported release verification receipts.
- Native document associations for macOS, Windows, and Linux plus install, launch, offline, and uninstall smoke coverage for `.app`, `.dmg`, NSIS, MSI, AppImage, and Debian packages.
- A schema-validated registry of seven first-party workflow templates with fixed verification profiles, real previews, executable source, and contributor submission guidance.
- GitHub Discussions, a contributor-ready issue queue, `CODEOWNERS`, Dependabot, CodeQL for Rust/TypeScript/workflows, OpenSSF Scorecard, immutable Action pins, and least-privilege workflow policy enforcement.

### Known limitations

- `rustframe-api` still requires its initial npm publication with 2FA or Trusted Publishing before the registry-only generated-project path is supported.
- Research Desk end-user downloads are not declared trusted until Developer ID and Authenticode credentials are available and the signed release workflow passes on downloaded artifacts.
- Linux desktop support remains X11-only; native Wayland support is not claimed by this candidate.

## [0.1.0-rc.1] - 2026-08-13

### Added

- Standalone Vite project creation for TypeScript, JavaScript, React, Vue, and Svelte.
- Manifest schema v1, deterministic database type generation, and the typed `rustframe-api` frontend package.
- Window-scoped permissions, opaque filesystem grants, watchers, atomic database batches, change events, online backup, and safety-backed restore.
- `cargo-packager` integration for macOS, Windows, and Linux native artifacts.
- Research Desk as the public API end-to-end example.

### Changed

- The public runtime crate is named `rustframe-runtime` while its Rust import remains `rustframe`.
- The CLI binary is named `rustframe` and discovers the nearest `rustframe.json`.

### Removed

- Repository-relative generated runner dependencies and the `apps/` parent-directory requirement.

[Unreleased]: https://github.com/OthmaneBlial/rustframe/compare/v0.2.2...HEAD
[0.2.2]: https://github.com/OthmaneBlial/rustframe/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/OthmaneBlial/rustframe/compare/v0.1.0-rc.4...v0.2.1
[0.1.0-rc.4]: https://github.com/OthmaneBlial/rustframe/compare/v0.1.0-rc.3...v0.1.0-rc.4
[0.1.0-rc.3]: https://github.com/OthmaneBlial/rustframe/compare/v0.1.0-rc.2...v0.1.0-rc.3
[0.1.0-rc.2]: https://github.com/OthmaneBlial/rustframe/compare/v0.1.0-rc.1...v0.1.0-rc.2
[0.1.0-rc.1]: https://github.com/OthmaneBlial/rustframe/releases/tag/v0.1.0-rc.1
