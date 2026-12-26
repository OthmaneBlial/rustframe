# Launch kit

| | |
|---|---|
| [posts.md](posts.md) | Drafts for Hacker News, Reddit, X, Bluesky and Mastodon |
| [plan.md](plan.md) | Seven days, one job a day, and what to measure |
| [release-v0.2.0.md](release-v0.2.0.md) | The release notes |
| [media/demo.mp4](media/demo.mp4) | 29 seconds, 1920x1080, silent, captions in the picture |
| [media/demo.gif](media/demo.gif) | The same recording for the README |
| [social-preview.png](../../site/assets/social-preview.png) | 1280x640 card |
| [Screenshots](../../site/assets/screenshots/native) | Five apps and the permission sheet, in real macOS windows |

The recording and screenshots come from the **Product media** workflow, which opens the real program on a macOS runner. Waiting time is cut from the video, so do not use it to show speed; the [benchmarks](https://othmaneblial.github.io/rustframe/benchmarks.html) do that. To rebuild it, download `demo.mov` from the workflow and run `node scripts/render_demo_video.mjs demo.mov 5 10.35 16.2` with the times that match your recording.
