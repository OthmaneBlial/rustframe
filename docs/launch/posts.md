# Launch posts

Drafts. Nothing here has been posted. Change the words until they sound like you, and answer every comment yourself. Ask nobody to upvote or star: Hacker News and Reddit remove posts for that.

## Show HN

**Title:** Show HN: RustFrame – Open any HTML file as a local desktop app

**Link:** https://github.com/OthmaneBlial/rustframe

**First comment:**

> Hi HN. I kept getting useful little tools from AI assistants as one HTML file, and they all ended up the same way: a browser tab that forgot everything, or a folder of files I was a bit afraid to open.
>
> `rustframe run app.html` opens one in its own window. It gets a SQLite database on disk, and no network. Before any of its code runs you see a sheet with what it can touch. If the file changes, you are asked again. `rustframe bundle app.html` turns it into an app you can send to someone.
>
> It uses the system's web view, so there is no bundled Chromium and nothing to compile. The median launch on GitHub's machines was between 0.3 and 0.6 seconds.
>
> What it does not do: the bundles are not signed, so macOS and Windows warn the recipient. Bundles are made for the system you are on. If you allow a site, the app can send it anything the app can see. Linux needs WebKitGTK 4.1.
>
> You can paste a file into the playground without installing anything: https://othmaneblial.github.io/rustframe/#try
>
> I would most like to hear about HTML files that do not work, and holes in the permission model. The threat model is in docs/threat-model.md.

**Answers to have ready**

- *Why not just open it in a browser?* A `file://` page has fragile storage, can reach the internet, and never tells you either of those things.
- *Why not Tauri?* Use Tauri when you are building a product. This is for a file you already have.
- *How is this different from Capsule?* Capsule keeps the app and its data in one document, and people open it with Capsule or a browser. RustFrame can work with files you pick, and makes an app that opens on its own.
- *Is the sandbox real?* The rules are enforced outside the page: a content policy sent with every response, name resolution on Windows, and native code that checks every call. CI opens a hostile page on three systems and fails if a local server hears anything. It is still a browser engine, so its bugs apply.

## Reddit

Read each community's rules on the day. Post to one, answer for a day, then decide about the next.

**r/LocalLLaMA** — *I made a way to keep the single-file HTML apps my local model writes*

> Local models are good at writing one-file tools, and I had nowhere to put them. This opens one in its own window, gives it SQLite, and keeps the network off, which matters when nobody has read the code. There is a prompt and an llms.txt that teach a model the API. I would like to know which models get it right first time. MIT licensed: [link]

**r/selfhosted** — check first whether desktop tools are allowed.

> Not a server, and that is the idea: small tools that keep their data in SQLite on your own disk with the network off. Five examples, one HTML file each: a budget, a time tracker, flashcards, a CSV explorer and a Markdown reader. [link]

**r/rust** — *RustFrame 0.2: a prebuilt wry/tao player that opens HTML files, and what WebView2 leaks during a cancelled navigation*

> The part this group may enjoy: on Windows, cancelling a navigation in WebView2 does not stop the request. My test server saw it. The fix was to make hosts that are not allowed fail to resolve. Code and test are linked. [link]

## X, Bluesky, Mastodon

**1** (attach `../../site/assets/film.mp4`)

> You asked an AI for a small tool and got one HTML file. Now what?
>
> rustframe run app.html
>
> Its own window. Its own SQLite database. No network. And you see what it can touch before it runs.
>
> Free, open source, macOS, Windows and Linux.

**2** (attach `sheet.webp`)

> This is the part I care about. Code nobody has read should have to ask first.

**3** (attach `marginalia.webp`)

> Marginalia: a Markdown reader with notes in the margin. One HTML file. It can read the folder you pick and nothing else.

**4** (link to `#try`)

> Paste any HTML file here to see what it would ask for, then run it in a closed frame. Nothing to install: https://othmaneblial.github.io/rustframe/#try
