# Launch kit

| | |
|---|---|
| [posts.md](posts.md) | Drafts for Hacker News, Reddit, X, Bluesky and Mastodon |
| [plan.md](plan.md) | Seven days, one job a day, and what to measure |
| [release-v0.2.0.md](release-v0.2.0.md) | The release notes |
| [film.mp4](../../site/assets/film.mp4) | The film: 60 seconds, 1920x1080, narrated. The full-quality file is attached to the release |
| [film.srt](media/film.srt) | Its captions, for sites that take a separate file |
| [media/demo.gif](media/demo.gif) | A real recording of the program, for the README |
| [social-preview.png](../../site/assets/social-preview.png) | 1280x640 card |
| [Screenshots](../../site/assets/screenshots/native) | Five apps and the permission sheet, in real macOS windows |

The recording and screenshots come from the **Product media** workflow, which opens the real program on a macOS runner. Waiting time is cut from the GIF, so do not use it to show speed; the [benchmarks](https://othmaneblial.github.io/rustframe/benchmarks.html) do that. To rebuild it, download `demo.mov` from the workflow and run `node scripts/render_demo_gif.mjs demo.mov 5 10.35 16.2` with the times that match your recording.

## How the film was made

It is an illustration, not a screen recording. The apps in it are the real files from `examples/html`, photographed state by state in Chrome with the playground's stand-in for RustFrame, inside drawn title bars. The permission sheet is the program's own output for `pocket.html`. The steel, the crane and the notes that hit the wall are drawn. No timing in the film is a measurement.

The narration is an ElevenLabs voice. The music and effects are synthesised by [score.py](film/score.py), so there is nothing to license.

To rebuild it, make a work folder holding `audio/` from [film](film) and `three.module.js` and `three.core.js` from three 0.186, then run, from `docs/launch/film`:

```bash
node capture.mjs WORK/shots sheet.html && node render.mjs WORK && python3 score.py WORK && ./finish.sh WORK ../media
```

`sheet.html` is the permission sheet as `sheet.rs` renders it. `node render.mjs WORK 12.5 40` draws single moments for a quick look.
