# Building Supernote plugins: a field guide

What we learnt building **Supernote Puzzles** (this repo): a plugin that
prints crosswords, Wordle and the Minute Cryptic as note pages, reads the
owner's handwriting, and marks answers on the page. It took over 100 device
builds. Most of the hard lessons are things the SDK's documentation doesn't
say, says vaguely, or gets wrong.

This guide is for people and for AI coding agents starting a new plugin. Read
the **Top 25** first. The rest is reference.

- **Measured on:** Supernote **Manta**, firmware **Chauvet 3.31.45**,
  `sn-plugin-lib` **0.2.3**, React Native 0.79.2, sn-plugin-template 1.0.13
  (Nov–Dec 2026).
- **Other devices** (A5X, A6X, Nomad) and other firmware may differ. Facts
  marked *(others)* come from other plugins' authors (see
  [PLUGIN-SURVEY.md](PLUGIN-SURVEY.md)), not from our device.
- **Evidence:** every claim here comes from a device log, a photo or a
  probe. The details, with build numbers, are in [DECISIONS.md](DECISIONS.md)
  (newest first), [SDK-NOTES.md](SDK-NOTES.md) and
  [M0-RESULTS.md](history/M0-RESULTS.md).

## Contents

1. [The top 25](#1-the-top-25)
2. [Where the official docs are vague or wrong](#2-where-the-official-docs-are-vague-or-wrong)
3. [Project setup, build and install](#3-project-setup-build-and-install)
4. [An architecture that makes device work bearable](#4-an-architecture-that-makes-device-work-bearable)
5. [Entry points and the plugin's life](#5-entry-points-and-the-plugins-life)
6. [Coordinates](#6-coordinates)
7. [Buttons printed on the page](#7-buttons-printed-on-the-page)
8. [Notes, pages and templates](#8-notes-pages-and-templates)
9. [Reading the owner's ink](#9-reading-the-owners-ink)
10. [Handwriting recognition](#10-handwriting-recognition)
11. [Writing to the page](#11-writing-to-the-page)
12. [What the screen redraws (and what it doesn't)](#12-what-the-screen-redraws-and-what-it-doesnt)
13. [Dialogs and the plugin view](#13-dialogs-and-the-plugin-view)
14. [Files, storage and permissions](#14-files-storage-and-permissions)
15. [Network](#15-network)
16. [Speed: numbers from the Manta](#16-speed-numbers-from-the-manta)
17. [Logging and privacy](#17-logging-and-privacy)
18. [Error codes](#18-error-codes)
19. [The device-testing loop (for people and agents)](#19-the-device-testing-loop-for-people-and-agents)
20. [Reusable code in this repo](#20-reusable-code-in-this-repo)
21. [Still unknown](#21-still-unknown)

---

## 1. The top 25

If you read nothing else:

1. **`setTimeout` doesn't run while the plugin's view is closed.** A 150 ms
   wait took 75 s, until the owner opened the plugin. Event callbacks and
   promises still run. Wait by reading again, never by a timer
   ([§5](#5-entry-points-and-the-plugins-life)).
2. **Coordinates differ by source.** `getElements` and motion events are page
   pixels (1920×2560 on the Manta). `event_pen_up` points are **EMR** units,
   rotated, even on SDK 0.2.3 ([§6](#6-coordinates)).
3. **Use picture elements, not `insertImage`.** `insertImage` puts the image
   in the page centre, and it vanishes at the next page edit. A picture
   element (type 200, which the SDK calls "currently unused") with a `rect`,
   written with `insertPageElements` or `batchUpdatePageElements`, lands
   exactly ([§11](#11-writing-to-the-page)).
4. **Pure white in a placed picture is see-through.** Every other grey covers
   the page.
5. **The note keeps its own copy of a picture** and reports another path for
   it, so you can't find your pictures by file name. Find them by position:
   the rect reads back exactly.
6. **`batchUpdatePageElements` is the write to use.** It deletes and inserts
   in one atomic step. It can't be a pure delete (an empty insert list
   fails), so keep one mark of your own you can rewrite.
7. **Never call `deletePageElements`** *(others: it unbinds the plugin and
   clears Undo)*. Never pass a layer to a page write (error 813).
8. **A write that removes a stroke redraws only that stroke's patch** of the
   screen. A write that removes no stroke redraws the page. To show your
   changes, follow a stroke-removing write with a small write that removes no
   stroke ([§12](#12-what-the-screen-redraws-and-what-it-doesnt)).
9. **Any plugin write to the page breaks the owner's Undo** for strokes
   written before it. There is no API to fix that. Tell your users.
10. **Free every element** you get from the SDK (`recycleElement(uuid)`), or
    calls start failing with 206 (element cache full).
11. **Recognition reads words well and single letters badly** (75–82%).
    It reads a column of letters as one-letter lines. Read rows, and lay a
    column out as a row by moving your private copies of the strokes
    ([§10](#10-handwriting-recognition)).
12. **`recognizeElements` takes the page size**, not the ink's bounding box.
    One call takes about 0.25–1 s. Run one at a time.
13. **A pen stroke gets its element number (`numInPage`) a little after the
    pen lifts**: usually within 0.3–0.5 s, sometimes seconds later. Until
    then `getElements` doesn't have it.
14. **Just after you open or create a note, the device may still report the
    previous one**, and at a reused path `getElements` may return the old
    note's strokes. Re-read until it settles.
15. **`createNote` only works while a note is open.** From the document
    reader (or from Settings) it answers 102.
16. **A custom template's name comes back as `user_<file name>`.** Put an id
    and a layout version in the file name and you can tell your pages apart.
17. **Installing an update empties the plugin's private folder and resets its
    permissions.** Anything kept there must be fetchable again.
18. **A permission prompt only shows while the plugin's view is open.**
    Asking from a page button or a listener hangs; ask when the view opens.
19. **`fetch` and `XMLHttpRequest` share the host app's cookie store** by
    default, and OkHttp follows redirects to other hosts and to http,
    re-sending custom headers. Don't send secrets this way
    ([§15](#15-network)).
20. **React Native's `alert()` does nothing.** Use
    `NativeUIUtils.showRattaDialog`. Its **right** button is "confirm"
    (`true`), the left is "cancel"; there are two buttons at most.
21. **Release builds drop `__DEV__` logs**, and writing a log file in
    `Document/` needs FILE:WRITE. Keep a log in memory, show it in your view,
    and write it to a file the owner can copy ([§17](#17-logging-and-privacy)).
22. **`versionCode` must rise on every build** or the device refuses it.
    Install with **Add Plugin** (Reinstall uses an old copy). Commit a fixed
    `pluginID`, or each clean build makes a new plugin. `buildPlugin.sh`
    exits 0 even when the native build fails ([§3](#3-project-setup-build-and-install)).
23. **Taps on the floating toolbar reach your motion listener**, and
    `canHandwrite()` stays `true`. Keep printed buttons where the owner won't
    park the toolbar.
24. **A pen tap leaves an ink dot** (a real stroke) on the page. A tap on a
    printed button needs tidying.
25. **The Manta is about 13 times slower than Node with the JIT off.** Test
    speed with `node --jitless` and multiply.

---

## 2. Where the official docs are vague or wrong

The SDK's documentation is mostly the doc comments in `sn-plugin-lib`'s type
declarations (0.2.3) and the template's README. Here is what they say, or
leave out, next to what the Manta does.

| Topic | What the SDK docs say (or leave out) | What the Manta does |
|---|---|---|
| Timers | Nothing. | `setTimeout` doesn't fire while the plugin view is closed (build 1073). Our SDK-call timeouts didn't fire either. |
| `event_pen_up` coordinates | 0.2.x makes stroke coordinates page pixels (`Element.ts`); pen-up events aren't singled out. | Pen-up points are still **EMR** (max 21632×16224 on a Manta, axes swapped). `getElements` and motion events are px. |
| Motion listener message | "`msg.pointers` is a `Pointer[]`". | We read `action`, `x`, `y`, `toolType` (1 finger, 2 pen) at the top level of the message, and that works. It fires for every pen and finger down, move and up, in notes and documents, with the view closed. |
| Picture elements | `TYPE_PICTURE = 200`: "currently unused". | They work: `createElement(200)`, set `picture: {picturePath, rect}`, insert. They land exactly. Pure white is see-through. The note copies the file and reports another path. |
| `insertImage(pngPath)` | "Inserts image." No position. | Lands in the page centre at its own size and vanishes on the next page edit. Don't use it. |
| `insertPageElements`, `batchUpdatePageElements` layer | "Pass null to let the terminal decide." | Pass nothing. An explicit layer is refused (813). |
| `batchUpdatePageElements` | "Deletes elements first and then inserts." | True, and atomic. An empty insert list is refused (106). It isn't undoable, and leaves no dead Undo entries. A batch that removes a stroke redraws only that patch of the screen. |
| `deletePageElements` | Documented like any other write. | *(others)* Unbinds the plugin from the note app (105 after) and clears Undo. We never call it. |
| Undo | Nothing. | After any plugin write the owner can't undo strokes written before it. After inserts, Undo is offered and does nothing; after a batch it isn't offered; after a lasso delete, one Undo brings the deleted marks back. |
| `saveCurrentNote` | "Call this API first to avoid data inconsistencies." | We never save. `getElements` sees unsaved ink. On 3.31.45 saving doesn't reset Undo (older firmware did, *others*). Never `reloadFile`: it drops unsaved ink. |
| `recognizeElements(elements, size)` | `size`: "width and height of the elements relative to the note page". | Pass the **page** size from `getPageSize`. A lasso rect throws (`getRealMaxX`, *others*). |
| Recognition quality | Nothing. | Words on a line 4/4; single letters 75–82%; a column of letters comes back as one letter per line. Changing a copy's pen type changes nothing. |
| `setRange(index, endIndex, values)` | Whether `endIndex` is inclusive isn't said. | **Inclusive** (probe P7). Changing a private copy's points changes what recognition reads, and never the page. |
| Points accessor `size()` | Returns the count. | Returns **-1** when empty. `getRange` asking past the end returns `[]` (all or nothing). |
| `getCurrentFilePath` | "Current file path." | Right on the Manta in general, but just after opening a note it can still name the previous one for up to about 2 s. *(others: the last note the plugin touched.)* |
| `canHandwrite` | "Whether the current view supports EMR handwriting." | `false` while the plugin menu is up; error 118 in the file manager's New Folder screen; still `true` when the tap is on the floating toolbar. Treat anything but `true` as "not on the page". |
| `createNote` | Four parameters. | Exactly those four keys. Only works while a note is open in the editor: 102 from the document reader and from Settings. 1202 if the note exists. Works in `Document/` folders. |
| Template names | Nothing. | `getNotePageTemplate` gives `user_<file name>` for a custom PNG template. |
| `hasPermission` | "0 = not granted, 1 = granted." | Treat 1 and 2 as granted. On the first install it answered 1 with no prompt. One update reset permissions (M3.3); a later one kept them (build 1115). Uninstalling resets them. |
| `requestPermission` | Returns -1/0/1/2. | Right. The prompt only shows with the plugin view open: from a page button it waited 2.5 minutes. |
| `registerButton(type, appTypes, button)` | `appTypes` 'NOTE' or 'DOC'. | 'DOC' is the document reader (PDF, EPUB). Our `PluginConfig.json` lists only `NOTE` in `supportTypes`, and the button still shows in documents. |
| `showRattaDialog(tip, leftBtnTxt, rightBtnTxt, isSuccess)` | Resolves a boolean. | Right button = `true` (black, highlighted), left = `false`. `('OK', '')` gives one OK button. It stays up until tapped. Unicode bold letters show; a combining underline came out uneven; the font isn't fixed-width. |
| `alert()` | (React Native) | Does nothing in the plugin host. |
| Network | INTERNET permission. | `withCredentials` defaults to the host's shared cookie store; OkHttp replaces a `Cookie` header you set, follows redirects and re-sends custom headers (only `Authorization` is dropped). HTTPS only. |
| Plugin folder | `getPluginDirPath()`. | Not permission-gated, and **emptied by every update**. |
| File writing | No text-file API. | Use `react-native-fs` (native build). It can't delete another app's file in shared storage: fall back to `FileUtils.deleteFile`. |
| Building | `buildPlugin.sh`. | Exits 0 when Gradle fails, never cleans `build/`, and makes a new random `pluginID` unless `PluginConfig.json` is committed. `reactPackages` in the built config decides which native modules load. |
| Installing | — | "The plugin version is too low" means `versionCode` didn't rise. Settings → Apps → Plugins → Reinstall uses a stale copy in `MyStyle/Plugins/`. |

---

## 3. Project setup, build and install

**Start** from sn-plugin-template 1.0.13 (React Native 0.79.2), and change its
`sn-plugin-lib` pin to `^0.2.3` (the template pins `^0.1.19`). 0.2.3 is the
only 0.2.x release; its methods match 0.1.65, but stroke, geometry and
picture coordinates become page pixels.

**Identity can't change later.** `pluginKey` in `PluginConfig.json`, the
`name` in `app.json`, and the `.snplg` file name must be the same. Commit
`PluginConfig.json` with a fixed `pluginID`: the build script otherwise makes
a random one on every clean build, and the device treats it as a new plugin.

**`PluginConfig.json`** ([ours](../PluginConfig.json)):

```json
{
  "name": "Puzzles",
  "pluginID": "<fixed 16 characters>",
  "pluginKey": "SupernotePuzzles",
  "jsMainPath": "index",
  "supportTypes": ["NOTE"],
  "versionName": "0.0.1",
  "versionCode": "1",
  "uses-permissions": [
    "plugin.permission.INTERNET",
    "plugin.permission.FILE:READ",
    "plugin.permission.FILE:WRITE"
  ]
}
```

**Native modules** (react-native-fs, for example) need the Gradle step of
`buildPlugin.sh`, which needs the Android SDK and JDK 17. It produces
`app.npk` and fills `reactPackages` in the built config from autolinking.
Only the modules listed there load on the device (*others*), not your
`getPackages()` list.

**CI** ([ours](../.github/workflows/ci.yml)): lint, typecheck, Jest, then
build. The build job:

- sets `versionCode` to `1000 + GITHUB_RUN_NUMBER`, so every build installs
  over the last one;
- runs `rm -rf build && bash buildPlugin.sh`;
- **checks the package**, because the script exits 0 even when Gradle
  fails: `app.npk` is in the zip, and `reactPackages` lists your native
  modules;
- uploads the `.snplg` as an artifact named with the version and
  `versionCode`, so the owner knows which build they installed.

**Install:**

1. Download the artifact. Don't unzip it: the device unpacks it.
2. Copy it to the device (we use `MyStyle/`).
3. Settings → Apps → Plugins → **Add Plugin**. Don't use Reinstall.
4. *(others)* If listeners fire twice after reinstalling, reboot.

Stamp the build into the code (we write `src/buildInfo.ts` in CI) and show it
in the plugin's view and at the top of every log. "Which build is this?" is
the first question of every bug report.

---

## 4. An architecture that makes device work bearable

You can't run `sn-plugin-lib` off the device, and every device test costs
the owner minutes. So:

- **One module touches the SDK.** [`src/sdk/device.ts`](../src/sdk/device.ts)
  is the only file that imports `sn-plugin-lib` and react-native-fs. It
  implements small interfaces ([`src/sdk/types.ts`](../src/sdk/types.ts)).
  Everything else is plain TypeScript, tested in Jest against fakes (over
  1000 tests). The device still surprised us, always with behaviour the
  fakes didn't model yet.
- **One result shape.** The SDK mixes styles: most calls resolve
  `{success, result, error}`, some return plain values, some throw, and
  `recycleElement`, `registerButton` and `registerEventListener` throw on bad
  input. [`src/sdk/result.ts`](../src/sdk/result.ts) turns every call into
  `{ok, value, ms}` or `{ok: false, code, message, ms}`, with timing. The
  timings went straight into the logs, and most speed work started there.
- **Model the device's quirks in the fakes** as you learn them: strokes that
  land late, a first read after a write that misses the new marks, pictures
  reported under another path, -1 from `size()`. A test then guards each
  lesson.
- **Probes before features.** Our first build was only experiments (M0:
  recognition, coordinates, templates, page buttons, network, marks), each a
  button in the plugin's menu that writes its results to the log. Most of
  §1 came from probes. When you don't know how the device behaves, build a
  probe, not a feature.
- **Write down every device result and decision**, newest first, with the
  build number and the evidence ([DECISIONS.md](DECISIONS.md)). Device
  behaviour beats docs and other plugins' notes, and you will need to know
  later why a strange rule exists.
- **Draw pages from one layout module.** [`src/layout/`](../src/layout/)
  defines every rectangle. The same numbers draw the template, map strokes
  to squares, and define the tap zones of printed buttons, so they can't
  drift apart. When a layout changes, version it in the template's file name
  and keep reading old pages with their own layout.

---

## 5. Entry points and the plugin's life

`index.js` registers the React component and starts the plugin
([ours](../index.js)):

```js
AppRegistry.registerComponent(appName, () => App);
start(); // PluginManager.init() first, then the listeners
```

In `start()` ([`src/main.ts`](../src/main.ts)):

- `PluginManager.init()` first. It tells the host the SDK version, which picks
  the coordinate system.
- **Toolbar button:** `PluginManager.registerButton(1, ['NOTE', 'DOC'], {id,
  name, icon, showType: 1})`. The icon is
  `Image.resolveAssetSource(require('./assets/icon.png')).uri`. 'DOC' adds it
  to the document reader.
- **Button presses:** `registerButtonListener({onButtonPress})`. The view
  opens with your component. Its state can outlive a closed view, so set the
  screen yourself on each press (we route back to the menu).
- **Life events:** `registerPluginLifeListener({onMsg})`. `state` 3 is stop
  and 4 unmounted: the view was closed (Done, back, a gesture).
- **Motion listener:** `registerMotionListener(1, {onMsg})` gets every pen
  and finger down, move and up, everywhere, with the view closed. Page
  buttons and our read-ahead are built on it ([§7](#7-buttons-printed-on-the-page)).
- **Pen-up events:** `registerEventListener('event_pen_up', 1, {onMsg})`
  gets an array of elements; `numInPage` is 0 until the host commits the
  stroke; points are EMR. *(others: two registrations in the same
  millisecond overwrite each other, since the subscription id is
  `Date.now()`.)* We didn't need it: the motion listener was enough.

**While the view is closed, your JavaScript still runs** when an event
arrives, and promises carry on. But **`setTimeout` doesn't fire**:

- Measured: a 150 ms wait after a pen tap took 75 s. It ran 145 ms after the
  owner opened the plugin (build 1073).
- So: never wait with a timer for something to land on the page. Read
  again, back to back, with a cap on the count and on `Date.now()`
  ([`src/app/mini.ts`](../src/app/mini.ts) waits for a pen tap's dot this
  way: up to 15 reads, 1.5 s).
- A "do X every N seconds" design can't work. Hang the work on events
  instead: our crossword read-ahead runs on pen lifts
  ([`src/app/readahead.ts`](../src/app/readahead.ts)).
- Timeouts around SDK calls are best effort only. `XMLHttpRequest.timeout` is
  native and does work.

Long work started from a page button runs with the view closed. If it needs
the user (a dialog), use `showRattaDialog`, which shows over the note. If it
needs a permission, it can't ask (see [§14](#14-files-storage-and-permissions)).

---

## 6. Coordinates

| Source | Units on the Manta |
|---|---|
| `getElements` stroke points | page px (1920×2560, portrait) |
| Geometry points, picture `rect` you write | page px |
| Motion listener `x`, `y` (finger and pen) | page px |
| `event_pen_up` element points | **EMR**: max 21632 × 16224, axes swapped |
| `getPageSize(path, page)` | 1920×2560 |

EMR to px for a portrait page, matched to 0.5 px on the Manta
([`src/ink/frame.ts`](../src/ink/frame.ts)):

```
x_px = (W-1) - y_emr * (W-1) / maxY
y_px = x_emr * (H-1) / maxX
```

*(others)* The A5X and A6X pages are 1404×1872 (EMR max 15819×11864). On
0.1.65 `getElements` points were EMR too.

Other details:

- The docked toolbar covers about the top 113–115 px. Don't print anything
  important there.
- `getCurrentPageNum()` is 0-based; `numInPage` is 1-based.
- Argument order differs: `getElements(page, path)`, but
  `getPageSize(path, page)`, `getElement(path, page, num)` and
  `getNotePageTemplate(path, page)`.
- Lines you write read back about 1 px off. Picture rects read back exactly.
  Match your own marks within 2 px.

---

## 7. Buttons printed on the page

A "button" can be part of the page template: print a box with a label, and
watch the motion listener for a tap inside it (Ink2Task's idea; ours is in
[`src/probes/tap.ts`](../src/probes/tap.ts) and
[`src/probes/p4.ts`](../src/probes/p4.ts)).

- **A tap** is a down and an up in the same zone that moved 50 px or less.
  Reset on cancel (action 3) or when more than one pointer is down. Finger
  and pen both work.
- **Guard every tap**: the open file is one of your notes
  (`getCurrentFilePath`), the page is one of yours (its template), and
  `canHandwrite()` answers exactly `true`. An error counts as "not on the
  page".
- **The floating toolbar is invisible to you.** A tap on its icons over your
  button fires the button, and `canHandwrite()` stays `true`. Keep buttons
  where the toolbar usually isn't, and make each button harmless or ask
  before anything costly.
- **A pen tap leaves an ink dot**: a real stroke, a few px across. Tidy it
  when you next write (strokes under about 60 px wholly inside a button
  area). It lands some time after the tap, so it may not be there yet. A pen
  tap on a **dialog's** button also leaves a dot on the page under it; a
  finger leaves none.
- **Debounce per button** (we use 2 s for a second tap on the same button).
  A tap on another button during a run can wait for it, then run.
- **Off your notes, ignore taps silently.** The listener sees every tap on
  every page, so never log them (they say what the owner is doing
  elsewhere).
- The listener's callback runs on the JS thread. Return fast; start async
  work and let it run.
- **Taps where the owner writes** (a crossword's printed numbers and
  clues): accept only a dot. Track how far the pen strays from where it
  touched over every move, not just down to up (an O ends where it
  began); we allow 12 px for a pen, 24 for a finger. Feed moves to the
  detector only while such a tap is under way, so writing costs nothing.
  Off your notes stay silent: a dot there is the owner's writing. Tidy
  the tap's dot with a tight rule (under 24 px, within 24 px of where the
  pen touched), so the owner's ink beside it stays.

---

## 8. Notes, pages and templates

**A template is the page's background.** It isn't an element: it can't be
erased, lassoed or moved, a blank page reports no elements, and everything
`getElements` returns is ink or your marks. It can't be changed after the
note is made.

- **Format:** a 1920×2560 8-bit RGB PNG, written to a folder like
  `MyStyle/<YourPlugin>/` with react-native-fs.
- **Making a note:**
  `PluginFileAPI.createNote({notePath, template, mode: 0, isPortrait: true})`.
  Exactly those four keys; absolute paths
  (`/storage/emulated/0/Document/...` works, as does `Note/...`). 1202 if the
  note exists.
- **`createNote` needs a note open in the editor.** From the document reader
  it answered 102 (build 1099). Tell the owner to open any note first. An
  existing note does open from the document reader.
- **Opening a note:** `PluginFileAPI.openFile(path, page)`; if that fails or
  answers `false`, `FileUtils.openFilePath(path)` (Ink2Task's way).
- **Which page is this?** `getNotePageTemplate(path, page)` answers
  `{name, md5}` with `name` = `user_<file name>`. We name templates
  `<game>-L<layout version>…-<hash>.png`, and old pages keep working after a
  layout change. The page index alone isn't enough
  (`insertNotePage`'s ordering isn't documented).
- **Just after opening or making a note**, `getCurrentFilePath` can still name
  the previous note (up to about 2 s of reads, build 1105), and right after
  making a note at a reused path the first `getElements` returned the old
  note's strokes (build 1073). Re-read until the path is right and the page
  looks fresh.

**Drawing pages on the device.** Static templates can be rendered at
development time (we used resvg and an OFL font, embedded as base64). Pages
that depend on downloaded data are drawn on the device: we wrote a small pure
TypeScript rasteriser with a pre-rendered glyph atlas, and a PNG encoder
([`src/render/`](../src/render/)). No native module, and the same code runs in
Jest. On the Manta a page took about 1 s to draw and 1.8–4.4 s to encode
before our speed pass; the pass made encoding about 5 times faster in Node
(not yet re-measured on the device).

---

## 9. Reading the owner's ink

```ts
const els = await PluginFileAPI.getElements(page, path); // page first
try {
  for (const el of els) {
    if (el.type !== 0) continue;               // 0 stroke, 200 picture, 700 geometry
    const n = await el.stroke.points.size();   // -1 when empty
    const pts = await el.stroke.points.getRange(0, n);
    // ...
  }
} finally {
  for (const el of els) PluginCommAPI.recycleElement(el.uuid); // or 206 later
}
```

- **`getElements` needs FILE:READ**, even for the open note (1503).
- **It sees unsaved ink.** Don't save first, and never `reloadFile`.
- **Points are accessors**, read with `await`: `size()` (-1 when empty) and
  `getRange(start, count)` (all or nothing).
- **Free every element** in a `finally`. The native cache fills (206).
- **Pen types:** ink pen 16, fineliner 10; SDK list 1, 10, 11, 12, 14, 15,
  16. Lasso paths arrive at pen-up as type 4: skip them.
- **Assign a stroke to a box by its centre** (or its first point). Leave
  strokes outside every box alone: margin notes belong to the owner.
- **Ink lands late.** A stroke gets its `numInPage` some time after the pen
  lifts (usually 0.3–0.5 s, sometimes seconds). A read just after a tap may
  not have its dot yet.
- **Element numbers shift** when the owner writes or erases during your run.
  Find the elements you will delete right before the write, check the same
  note and page are still open, and never delete by numbers from an old read.
- **`getLastElement()` isn't the stroke just written** (it returned another
  one in M0).
- *(others)* **Layers are a trap**: page writes act on one layer and refuse
  an explicit one. Keep everything on the main layer.

---

## 10. Handwriting recognition

`PluginCommAPI.recognizeElements(strokes, pageSize)` returns a string.

**What reads well** (M0 and M1, on the owner's hand):

| Input | Result |
|---|---|
| Words on a line | 4/4 exact |
| A crossword entry read as one word | nearly all right |
| One letter per box, read alone | 75–82% |
| A column of letters | one letter per line, little word context: Down answers 16/23 |
| The same column moved into a row first | 21/23 |
| Separate boxes in a row, read together | letters come back space-separated |

- **Single letters fail by shape**: blanks for I, L, O, U, J (a blank comes
  back fast, about 0.25 s), and look-alikes: O→"0", Z→"2", Y→"1", X→"✗"
  or "/", D→">", K→"v", V→"✓", A→"+", H→"#".
- **Read words, map letters back to boxes** when the count matches. Let a
  placeholder ("-", "?", any odd symbol) hold the place of a letter it
  couldn't read. Read a box alone only when no word gave it a letter.
- **Read columns as rows.** Take your private copies of a Down entry's
  strokes and shift their points with
  `stroke.points.setRange(0, n - 1, moved)` (the end is **inclusive**). The
  page doesn't change. Read every copy back and stop if one can't be put
  right. See [`src/ink/relayout.ts`](../src/ink/relayout.ts).
- **Changing a copy's pen type does nothing** (0 of 52 squares read
  differently as fineliner).
- **Take letters literally**, case-insensitively. Forgive only clear
  non-letter look-alikes. Forgiving "1" as I or L marks wrong answers right.
- **Errors:** 116 means recognition needs Wi-Fi once to activate. 117 is
  "recognition failed", and can repeat for the same group; splitting the group
  in halves often recovers it
  ([`src/recognise/resilient.ts`](../src/recognise/resilient.ts)).
  *(others: ink near the bottom of the page gave 117 on an A5X.)*
- **One call at a time.** The firmware handles one recognition at a time.
  A call takes 0.25–1 s (about 0.4–0.6 s for a word). A 10×9 grid's first
  full read was 77 calls and 39 s.
- **Cache readings** in memory, keyed by note, page, and the strokes' bounds
  and point counts, and reuse them while the ink is unchanged
  ([`src/recognise/cache.ts`](../src/recognise/cache.ts)). A second check with
  nothing changed went from 20 s to about 1 s.
- **Read ahead on pen lifts.** When the pen lifts in a new word, read the
  finished words in the background, and stop between calls when the owner
  taps something. The check then finds most of the page already read
  ([`src/app/readahead.ts`](../src/app/readahead.ts); being measured in
  build 1109).

---

## 11. Writing to the page

All page writes act on the **open** note's page. Elements must come from
`PluginCommAPI.createElement(type)`: hand-built objects are refused (106).
`userData` is thrown away *(others)*, so an element can't carry your own
data; recognise your marks by kind, pen, colour and position.

### Geometry (lines, polygons, circles)

- `insertGeometry({type, points, penColor, penType, penWidth})`, or a
  geometry element (type 700) in a batch. Types `straightLine`,
  `GEO_polygon`, `GEO_circle`, `GEO_ellipse`.
- `penWidth` is at least 100 (303 below that). 100 is a hairline.
  *(others: 100, 200 and 300 look the same; visible steps are 100, 400,
  900, 1600.)*
- Colours: 0x00 black, 0x9D dark grey, 0xC9 light grey, 0xFE white.
- `insertGeometry` answered `true` on the Manta; *others* saw `0` on
  success. Accept both.
- Geometry can't be filled. Use a picture.
- **The eraser erases plugin geometry** (builds 1070, 1086). If the owner
  mustn't erase it, make it a picture (whether the eraser can erase a picture
  isn't known yet).

### Pictures

- `createElement(200)`, then `el.picture = {picturePath, rect}`, and insert
  it with `insertPageElements` or a batch. It lands exactly on `rect`, scaled
  to it.
- **Pure white (0xFF) pixels are see-through**; the greys we used covered
  what was under them, printed template included. (So a card meant to hide
  the template would need a near-white such as 0xFE: an inference, not
  tried.)
- **Ink always draws above pictures**, whether written before or after.
- **The note copies the file** (to `/storage/emulated/0/.data/plugin/<n>.png`)
  and reports that path, not yours. Find your pictures by rect (within 2 px).
- Keep the PNG files in your own folder in shared storage and name them by
  content id. A file name is visible to the owner's file browser.
- Don't use `insertImage`: the image goes to the page centre and vanishes at
  the next edit.

### Replacing and removing

- **`batchUpdatePageElements(deleteNums, newElements, page)`** deletes, then
  inserts, in one step. It persists, it isn't on the owner's Undo stack, and
  it can't bring old marks back. We use it for every write that removes
  something, and `insertPageElements` when a write only adds.
- **It can't be a pure delete**: `newElements` must not be empty. Keep a
  mark of your own you can always rewrite (we keep a near-white hairline in a
  corner, the "anchor").
- **It can delete the owner's strokes** too: pen-tap dots, or ink under a
  letter the plugin prints. Only delete strokes you're sure about, and only
  those the read just before the write saw.
- **Never `deletePageElements`** *(others: unbinds the plugin and clears
  Undo)*.
- The lasso route (`lassoElements(rect)` → `getLassoElements` →
  `deleteLassoElements`) works and persists on the Manta, but the owner's
  Undo brings the deleted marks back. `setLassoBoxState(2)` after it gives
  904.
- **Don't rewrite marks that are already right.** A batch costs about 60 ms
  per element added (85 removed and 84 added: 5.3 s). Match existing marks
  within 2 px and write only the difference.

### Checking a write

- **Read the page back after writing.** Once, the first read after a write
  found none of the 12 new marks and the next read found all of them. Read up
  to three times before saying something didn't land.
- *(others)* On a Nomad the first insert after the plugin panel opens can be
  dropped with success reported. Never seen on the Manta, but count anyway.

### Undo

Every plugin page write is an Undo barrier for the owner's earlier strokes:
after inserts, Undo is offered and does nothing; after a batch it isn't
offered. Undo within one writing session, between plugin writes, still
works. There is no undo or history API. Write as rarely as you can, and tell
users to erase instead of undo.

---

## 12. What the screen redraws (and what it doesn't)

This cost us more device builds than anything else. The note in the file is
right; the **screen** may not show it.

| What happened | What the screen showed |
|---|---|
| A batch that removed no stroke | The whole page redrawn |
| A batch that removed a stroke (a tap dot, ink) | Only the removed stroke's patch redrawn; your other changes not shown |
| A write after a pen tap, with the tap's dot left on the page | Nothing redrawn, unless a stroke was removed in this write or an earlier one |
| The owner's stroke landing in the note during your write | Only that patch redrawn |
| Removing a pen stroke | Sometimes a stuck patch (about 48 px around a dot), as it looked at some moment; later redraws didn't clear it |
| A dialog with no write before it, after a pen tap | Once, the owner's recent letters went from the screen (they were still in the note) until the next write |
| A dialog closing | Usually a redraw |
| A finger tap | Redraws as expected |

**The pattern that works:**

1. If the write removes strokes, do that write first: remove the strokes and
   rewrite your anchor mark (a batch can't be a pure delete).
2. Then a second write that removes **no** stroke (your anchor mark alone, or
   the real changes). That one redraws the whole page.
3. Before a dialog that changes nothing on the page, do the same two writes
   so the screen is current under the dialog.

The two writes cost about 0.12–0.5 s. Don't try `reloadFile` to force a
redraw: it drops unsaved ink.

---

## 13. Dialogs and the plugin view

- **`alert()` does nothing.** Use
  `NativeUIUtils.showRattaDialog(text, leftLabel, rightLabel, isSuccess)`.
  It shows over the note, even from a page button with the view closed.
- **The right button is "confirm"**: black, highlighted, resolves `true`. The
  left resolves `false`. Labels `'OK'` and `''` give a single OK button. Put the
  safe answer ("Fix it") on the left and the usual one ("Check it") on the
  highlighted right. We first had them the other way round, and every answer
  did the opposite of its label.
- **Two buttons at most.** For more choices, print buttons on the page or
  open your view.
- It stays up until tapped. We don't wait forever: a dismissed question
  counts as "no" after 2 minutes, so it can't block the next run.
- **Don't wait on a one-button dialog** from a page-button tap or a run.
  Show it and carry on (`sayOverNote`). Build 1112 awaited CHECK's result
  dialog inside the tap handler; when that dialog went away without OK,
  the tap stayed "running" and every later tap on the page was dropped,
  unlogged, for minutes. Log a tap you drop, on a game note.
- **Text:** Unicode letters show. Mathematical sans-serif bold letters
  (U+1D5D4 for A, U+1D5EE for a) show as bold, good for highlighting
  ([`src/mc/hint.ts`](../src/mc/hint.ts)); a combining underline came out
  uneven. The font isn't fixed-width, so columns don't line
  up exactly.
- **Don't log dialog text** if it can contain content (answers, the owner's
  words).
- **The plugin view** is full screen (`showPluginView()` takes no size). It's
  ordinary React Native. Design it for the finger: *others* report the pen
  writes into the note underneath. Opening it is a page flash and a context
  switch, so keep the main loop on the page and use the view for menus and
  for things that mustn't be on the page.
- **Text shown in your view after `closePluginView()` is never seen.** A
  menu action that opens a note closes the view first, so whatever it
  returns for the view's result line is lost. Ask *before* closing (a
  confirm dialog over the view), or say it with `showRattaDialog` over the
  note afterwards. We lost "opened yesterday's instead" and "tap ACROSS to
  show the clues" this way until the owner noticed
  ([`src/app/notes.ts`](../src/app/notes.ts) `sayOverNote`).

---

## 14. Files, storage and permissions

**Permissions** are declared in `PluginConfig.json` and granted at run time:

- `PluginManager.hasPermission(p)` → 0 no, 1 or 2 granted.
- `requestPermission(p, description)` → -1 dismissed, 0 refused, 1 this
  time, 2 always. The description only shows after an earlier refusal.
- **The prompt only shows with the plugin view open.** Ask when the view
  opens (we ask for file and network access on every toolbar press, if
  missing). From a page button, don't ask: say "open the plugin" in a dialog.
- One prompt at a time: share a pending request between callers.
- **An update may reset permissions**, network included: one did (M3.3), a
  later one didn't (owner, build 1115). Uninstalling resets them. Check
  before each use either way.

**Folders:**

- Gated by FILE:READ/WRITE: `Document`, `EXPORT`, `INBOX`, `MyStyle`, `Note`,
  `SCREENSHOT` (all under `/storage/emulated/0/`).
- **The plugin's own folder** (`PluginManager.getPluginDirPath()`) needs no
  permission and isn't visible to the owner. **Every update empties it.**
  Keep only what you can rebuild or download again, and handle "it's gone"
  as a normal case.
- Templates and picture files go in shared storage (we use
  `MyStyle/<plugin>/`): the note app reads them from there.
- Our notes live in `Document/Games/...`: `createNote` and opening both work
  there.

**Writing files:** the SDK has no text-file write (`FileUtils` can copy,
rename, delete and list). Use react-native-fs 2.20.0 (needs the native build;
the host doesn't provide it). RNFS couldn't delete a file the owner had copied
over USB (another app's file in shared storage); `FileUtils.deleteFile` is
the fallback.

**Files the owner copies off over USB:** a computer can keep showing an old
size for a file rewritten in place (two of our logs arrived cut off). Write a
new file name each time and call `RNFS.scanFile` after writing.

---

## 15. Network

- Declare and request `plugin.permission.INTERNET`. HTTPS only.
- **Cookies:** React Native's `fetch` and `XMLHttpRequest` default to
  `withCredentials`, which on Android uses the host app's shared cookie
  store. OkHttp then replaces a `Cookie` header you set, and saves cookies a
  server sets where other code can see them. For anything with a secret, use
  `XMLHttpRequest` with `withCredentials = false`
  ([`src/sdk/xhr.ts`](../src/sdk/xhr.ts)).
- **Redirects:** OkHttp follows them, to other hosts and to http, and
  re-sends custom headers and a `Cookie` header (only `Authorization` is
  dropped). The plugin can't refuse the redirect first. So we send no secret
  through it at all.
- **Timeouts:** set `xhr.timeout`. It's native and runs with the view closed;
  a JS timer doesn't.
- **Speed:** the first request of a session took 10–11 s; later ones 50 ms to
  1.4 s.
- **Data a web page ships in its scripts** (the NYT Wordle's word list, for
  example) can be downloaded on the device instead of committed: fetch
  the page, take its script URLs (same host only), and scan each script
  with a small linear parser rather than a regex over hundreds of KB.
  Keep the result in the plugin's private folder with a date, and refresh
  it now and then; an update empties that folder, so expect to download
  again ([`src/nyt/wordlist.ts`](../src/nyt/wordlist.ts),
  [`src/puzzles/wordlist.ts`](../src/puzzles/wordlist.ts)). Try last
  time's script first, cap the bytes, and back off when the data isn't
  found so a page change doesn't cost a download at every tap.

---

## 16. Speed: numbers from the Manta

| What | Time |
|---|---|
| `recognizeElements`, one word | 0.4–0.6 s (0.25–1 s range; a blank answer about 0.25 s) |
| A full 52-box page read one box at a time | 20 s |
| First full read of a 10×9 grid (77 calls) | 39 s; with the cache and nothing changed, about 1 s |
| `batchUpdatePageElements` | about 60 ms per element added; 118 marks 7.7 s; a small write 0.12–0.18 s |
| `createNote` | about 80 ms |
| Drawing a page in TypeScript | 1 s the first time in a session, 0.15 s after |
| Encoding a 1920×2560 PNG in TypeScript | 7.2 s at first, 1.8–4.4 s after the first fixes; the speed pass after that made it 5× faster in Node (device not re-measured) |
| Drawing one letter picture | about 0.1 s |
| First HTTPS request of a session | 10–11 s |

**Estimate before you build:** Node with `--jitless` ran our code about 13
times faster than the Manta, with the same proportions between steps. Run
your hot paths that way and multiply.

What made the biggest difference for us: fewer recognition calls (read
words; skip what an earlier reading settled; cache; read ahead), and fewer
elements per write (keep marks that are already right).

---

## 17. Logging and privacy

- **Release bundles drop `__DEV__` logs.** Use your own logger and always
  print one start-up line: build, SDK version, device type.
- **Logs in memory until FILE:WRITE is granted**, then appended to a file in
  `Document/<plugin>/` with rotation ([`src/diag/`](../src/diag/)).
- **Show the log in the plugin's view** ("Show log"), and a "Write log now"
  that writes the whole session to a new file name, with the line count and
  the last line's time, so the owner can check the copy is complete.
- **Log counts and timings, not content.** Owners send logs back, and logs
  end up in issues and chats. In this project:
  - no puzzle answers, ever; what the recogniser read from the owner's own
    ink only where needed, and masked otherwise;
  - no document names, and no taps or events on files that aren't yours;
  - no URLs that carry where the owner is (a time zone), no local clock
    times;
  - no secrets, not even their length;
  - file names of pictures by content id only.
- **Log every SDK failure with its code and time** (`describe()` in
  [`src/sdk/result.ts`](../src/sdk/result.ts): `ERR 117 Recognition failed
  340ms`).

---

## 18. Error codes

| Code | Meaning | Seen when |
|---|---|---|
| 100, 107 | SDK-side validation or transfer failed | bad arguments (returned, not thrown) |
| 102 | API not allowed here | `createNote` from the document reader or Settings |
| 105 | No note app bound | *(others)* after `deletePageElements` |
| 106 | Invalid parameters | an empty insert list in a batch; a hand-built element |
| 116 | Recognition needs Wi-Fi activation | first recognition on a device |
| 117 | Recognition failed | some stroke groups; split and retry |
| 118 | Handwriting app isn't open | `canHandwrite()` in the file manager |
| 206 | Element cache full | elements not recycled |
| 207 | Bad element number | |
| 303 | Pen width must be ≥ 100 | |
| 813 | Layer mismatch | any explicit layer on a page write |
| 900, 904, 905 | No lasso / no lasso action / bad selection area | `setLassoBoxState(2)` after `deleteLassoElements` (904) |
| 1201 | File missing | |
| 1202 | Note already exists | `createNote` |
| 1207 | Page doesn't exist | |
| 1500 | Permission not declared | |
| 1501–1503 | Write / delete / read permission not granted | `getElements` without FILE:READ (1503) |

---

## 19. The device-testing loop (for people and agents)

An AI agent can write and test almost all of a plugin, but it can't touch the
device. The owner is the only one who can. What worked for us:

1. **Small builds, one question each.** Every push builds an artifact. Tell
   the owner its exact name (`SupernotePuzzles-v0.1.0-1109`), so they know
   which build they're testing.
2. **A short checklist per build**: numbered steps, what they should see, and
   what to send back (the log file from "Write log now", a photo or a
   screenshot of the page). Keep it in the repo
   ([example](history/PRINT-DEVICE-CHECKLIST.md)).
3. **Read the log before anything else.** Timings and counts in the log
   settle most questions; the photo shows what the screen did (which the log
   can't: see [§12](#12-what-the-screen-redraws-and-what-it-doesnt)).
4. **Write down the result** as a decisions entry with the build number:
   what was measured, what we inferred (and say it's an inference), what we
   decided, what we rejected.
5. **Turn each lesson into a test** with a fake that behaves like the device.

**Notes for agents:**

- Don't trust "success" from a write: read the page back.
- Don't trust the SDK's doc comments where this guide disagrees; and don't
  trust this guide over a newer device log.
- When the owner reports something odd on the screen, suspect the redraw
  rules first (the note may be right and the screen stale).
- Ask before anything that touches the owner's ink. Deleting a stroke is the
  one write the owner can't get back.
- Keep the owner's content out of commits, tests and logs. Use invented test
  data.

---

## 20. Reusable code in this repo

Plain TypeScript with tests in `__tests__/`. The repo has no licence file
yet, so ask the owner before copying code; the patterns are free to reuse.

| Need | File |
|---|---|
| SDK behind interfaces, one result shape | [`src/sdk/types.ts`](../src/sdk/types.ts), [`src/sdk/device.ts`](../src/sdk/device.ts), [`src/sdk/result.ts`](../src/sdk/result.ts) |
| Permissions: check, ask once, never from the page | [`src/sdk/permissions.ts`](../src/sdk/permissions.ts) |
| HTTPS GET without the shared cookie store | [`src/sdk/xhr.ts`](../src/sdk/xhr.ts) |
| Tap detection on printed buttons | [`src/probes/tap.ts`](../src/probes/tap.ts), [`src/probes/p4.ts`](../src/probes/p4.ts) |
| EMR ↔ px | [`src/ink/frame.ts`](../src/ink/frame.ts) |
| Strokes to boxes | [`src/ink/assign.ts`](../src/ink/assign.ts) |
| A column read as a row (moving private copies) | [`src/ink/relayout.ts`](../src/ink/relayout.ts) |
| Recognition with split-on-117 | [`src/recognise/resilient.ts`](../src/recognise/resilient.ts) |
| Reading cache | [`src/recognise/cache.ts`](../src/recognise/cache.ts) |
| Reading in the background on pen lifts | [`src/app/readahead.ts`](../src/app/readahead.ts) |
| Pages drawn on the device (raster, glyph atlas, PNG) | [`src/render/`](../src/render/) |
| Layout as data (template, tap zones, stroke mapping) | [`src/layout/`](../src/layout/) |
| Logger, file sink with rotation | [`src/diag/`](../src/diag/) |
| CI that builds, checks and versions the `.snplg` | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) |

---

## 21. Still unknown

Things we haven't measured, so treat them as open:

- Whether recognition running while the owner writes slows the pen or the
  screen (build 1109 asks).
- What clears a stuck patch left by a removed pen stroke.
- Whether the eraser can erase a placed picture.
- Whether a dismissed `showRattaDialog` ever resolves (we time out, or
  don't wait). Build 1112's dead Mini buttons fit "never".
- Whether `FileUtils.openFilePath` opens a folder in the file manager (its
  typing says so; we've only opened notes with it). The build after 1114
  asks (test plan S6).
- `recognPoints` couldn't be filled with `add` on a scratch stroke; why is
  unknown (we didn't need it).
- Everything on the A5X, A6X and Nomad, and on firmware other than Chauvet
  3.31.45.

If you measure any of these, please add the result here with the device,
firmware and build.
