# Roadmap

RustFrame turns an HTML file into a desktop app that keeps its data on your computer. Work that does not make that simpler, safer or more useful waits.

## Next

- Signed and notarized downloads of the RustFrame command itself. This needs paid certificates.
- Publishing `rustframe-api` on npm and current versions on crates.io. Nothing in the quickstart depends on them.
- Native Wayland windows. Today they open through XWayland.
- Tests that upgrade and uninstall each installer format ([#11](https://github.com/OthmaneBlial/rustframe/issues/11)).

## Being considered

- A background-job API with progress and cancellation ([#6](https://github.com/OthmaneBlial/rustframe/issues/6)).
- Bundling for another system than the one you are on.
- App icons on Windows and Linux bundles.

## Not planned

- A broad plugin system. Tauri and Electron do that well.
- Access that a person cannot understand from the permission sheet.
- Telemetry.

Ideas are welcome in [Discussions](https://github.com/OthmaneBlial/rustframe/discussions).
