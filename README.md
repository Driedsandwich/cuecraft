# CueCraft

Short game sounds can carry gameplay information that players who are deaf or hard of hearing, or who play muted, may miss. CueCraft helps game authors turn short sound effects into visible cues. CLAP, an audio-text model, proposes three sound categories. Each category provides an editable English caption, a longer caption, an icon ID and a display time. An author reviews a suggestion, assigns it to a game event and confirms it before export. The three-door room runs the same task with sound, without sound, and with a visible cue in silence.

- Live app: https://driedsandwich.github.io/cuecraft/
- Demo video (3 min 19 s, captions only): https://youtu.be/7sVPLoa6WVI

![CueCraft Playtest view with three doors, mode buttons and the sound cue details panel](docs/playtest.png)

## Try it

1. Open **Playtest**, press **Play muted** and pick the door that knocked. Switch to **Muted + cues** and try again.
2. Open **Sounds**, select a bundled clip and use **Classify sample**, or add your own short effect. Compare the three suggestions, edit the caption and confirm the cue.
3. Enter your game's required event IDs in **Events** and export the cue manifest. If it includes a `door.knock` cue, load it back into Playtest with **Load cue manifest**.

The first classification downloads about 183 MB of model and runtime files.

## What has been measured

- On 35 sound effects from one asset maker, the top-ranked category was correct for 21 and one of the top three for 32 ([results](evaluation/RESULTS.md)).
- The built app passes automated checks in headless Chromium and Playwright's WebKit build on macOS and Linux.
- Next: playtests with deaf and hard-of-hearing players and players who play muted, a measure of authoring time, and Safari on physical devices.

## Run locally

Use Node.js 22.13 or newer with npm. In a POSIX shell (macOS or Linux), run these commands from this directory. `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` skips the optional CUDA binaries of `onnxruntime-node`, which CueCraft does not use.

```sh
ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci
npm run dev
```

Open the local URL that Vite prints. **Playtest** is the landing view. Press **Play muted** to start the room or select a different mode above the doors.

CueCraft uses the Doorway amber palette. See [DESIGN.md](DESIGN.md) for its colors and accessibility cues.

- Use **Add sound** or **Sounds** to choose an authorized local WAV, Ogg Vorbis, MP3 or M4A (AAC) effect. Run **Classify in browser**, then compare the three CLAP cosine similarities. Preview the clip, choose a candidate, edit the display text, enter an event ID and choose **Confirm and assign cue**.
- Enter the game's required event IDs in **Events**, one per line. This view shows each assignment and any missing cues. Use **Export cue manifest** to download the JSON after all required events have a confirmed cue.
- Sounds includes the bundled room knock and a demo footstep. Select either clip and use **Classify sample** to run CLAP. The room knock's top three also appear in Playtest. The room uses its bundled manifest. Your project manifest contains the cues you confirm in the editor.

CueCraft keeps authoring and playtest state for the current page session. Download the manifest and trial log before refreshing or closing the tab.

The first classification fetches roughly 161 MB of public quantized CLAP weights and 22 MB of ONNX Runtime files. The browser then runs inference in a Web Worker. Sounds shows loading with the download sources and any measured weight bytes, followed by model readiness or the reason loading failed. After a load failure, **Retry** starts a fresh worker and classifies the same sound. The page sends no audio to the model host and uses no API key. The browser and the local Node tools keep the submitted clip in memory during use. They do not record it or store it on disk. The manifests contain asset paths and display data.

To build and serve the production app locally, use these commands and open the URL that Vite prints.

```sh
npm run build
npm run preview
```

Deploy the generated `dist/` files to a static HTTP host at the site root or under a subdirectory. To serve the generated build with Python, run `python3 -m http.server 4173 --directory dist` and open `http://localhost:4173`.

Browser classification needs internet access to load the pinned ONNX Runtime module and WASM from jsDelivr and the public CLAP model from Hugging Face. The selected audio stays in the browser.

For Node, set `CUECRAFT_CACHE_DIR` to an absolute directory if you want to choose where the downloaded model files are cached. For a local copy, set `CUECRAFT_MODEL_DIR` to the parent of `Xenova/clap-htsat-unfused/`. Place `config.json`, `preprocessor_config.json`, `tokenizer.json`, `tokenizer_config.json`, `onnx/audio_model_quantized.onnx` and `onnx/text_model_quantized.onnx` in that model directory, from the pinned revision below. The Node runtime uses those files directly when this variable is set. [Pinned Xenova ONNX model](https://huggingface.co/Xenova/clap-htsat-unfused/tree/c28f2883575e590e04d3146ff0713c2448d691ba)

## Classifier and manifest

`classifyAudio(audio, candidates, { minConfidence, metalClickMargin })` in [src/classifier.js](src/classifier.js) accepts one mono 48 kHz `Float32Array` normalized to ±1 and 3–32 candidate objects. Each object has a unique `category` ID and exactly three distinct English `prompts`. The same function runs in the browser worker and Node. The browser and Node decode and downmix WAV or Ogg Vorbis game effects of up to 10 seconds and 5 MiB. The browser also accepts MP3 and M4A (AAC) and requires browser support for the selected codec.

The classifier normalizes each prompt embedding, averages the three embeddings per category and normalizes that average. It ranks by cosine similarity to the normalized audio embedding. The exposed confidence is the cosine score clipped to `[0, 1]`, so it is a similarity score. The default cutoff is `0.20`. When the top score falls below it, the classification returns `unknown` and the three diagnostic ranks. The draft list is empty. For a known result the three suggestions are editable and start with `confirmed_by_author: false` and no event ID.

[The English category templates](data/categories.json) define `caption_short`, `caption_long`, `icon` and `duration_seconds`. Export converts seconds to `duration_ms`. [The JSON Schema](schema/cue-manifest.schema.json) defines the versioned manifest. The validator compares its event assignments against a caller-supplied list and reports missing IDs, unassigned, duplicate or unexpected cues, unconfirmed drafts and unknown sounds. `direction_source` is `game_coordinates` when the game should calculate direction from its event and listener positions. Use `none` for a nondirectional cue. A manually authored cue may use `confidence: null`.

## HTTP and MCP

Start the HTTP server with `npm run api`. It binds to `127.0.0.1:4174` by default. Set `CUECRAFT_PORT` to choose a different port. Both endpoints accept JSON.

- `POST /cue-drafts` takes `sound_file` (a game-relative asset path), `audio_base64` (the WAV or Ogg Vorbis encoded as standard padded base64), `candidates` and `license_confirmed: true`. Use this flag for permissible game effects free of voice and everyday recordings. Built-in categories supply English templates. A custom category must provide `caption_short`, `caption_long`, `icon` and `duration_seconds`. The optional `min_confidence` and `metal_click_margin` are numbers from 0 to 1. The latter defaults to 0 and can enable the evaluation's top-two ambiguity check.
- `POST /cue-manifest/validate` takes `manifest` and `required_event_ids`. It returns `{ valid, issues }` where each issue has a `code`, `path` and `message`. A failed manifest check still returns HTTP 200. Invalid draft inputs return HTTP 400.

This example calls both endpoints using the bundled samples.

```sh
node --input-type=module - <<'JS'
import { readFile } from 'node:fs/promises';

async function post(route, data) {
  const response = await fetch('http://127.0.0.1:4174' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  console.log(response.status, await response.json());
}

const sound_file = 'footstep04.ogg';
const audio = await readFile('evaluation/audio/rpg-audio/' + sound_file);
const candidates = JSON.parse(await readFile('data/categories.json', 'utf8'));
await post('/cue-drafts', {
  sound_file, candidates, license_confirmed: true, audio_base64: audio.toString('base64'),
});

const manifest = JSON.parse(await readFile('data/room-manifest.json', 'utf8'));
await post('/cue-manifest/validate', { manifest, required_event_ids: ['door.knock'] });
JS
```

A local MCP host can launch `node /absolute/path/to/cuecraft/src/mcp.js` on stdio. It exposes `cue_drafts` and `cue_manifest_validate` with the same input fields and JSON results as HTTP. The process uses stdout for MCP messages. Set the optional model directory or cache environment variable in the host configuration if needed. [MCP TypeScript SDK stdio guide](https://ts.sdk.modelcontextprotocol.io/server)

## Compare the room modes

Choose a mode and run several trials. A door and onset between 1 and 2.5 seconds are selected for each trial. In sound mode the effect plays three times and pans toward the source. The visual mode reads the bundled [room manifest](data/room-manifest.json) by default, substitutes the direction computed from the coordinates, and shows an arrow with a caption, the door letter and a knock icon on the corresponding door. The silent mode presents the same room and timer.

Choose **Load cue manifest** to try an exported JSON file's `door.knock` cue in the next visual run, or **Use bundled cues** to restore the default. Playtest shows the active manifest, counts unused cues, and keeps the previous manifest if validation fails. Each downloaded trial records the manifest's source and the SHA-256 of its original bytes.

The trial ends when you choose a door or at 15 seconds. **Restart** discards an unfinished attempt and starts a fresh run in the selected mode. The on-screen results show found and missed counts with the number of completed runs in each mode. The downloaded JSON records the mode, expected and selected door, outcome, elapsed time, cue onset and response time when available. Per-mode totals count correct choices as clears and all other outcomes as misses. The separate `wrong_door`, `before_cue` and `timeout` counts show what happened. A miss is a gameplay measure. The record cannot establish whether someone perceived a cue.

## Evaluation and verification

The 35-clip benchmark uses Kenney effects whose SHA-256 hashes differ from the 39 files in the November 20 run. The labels, ten candidate categories, three prompts per category and both threshold settings were fixed before inference. The baseline ranked 21/35 first (60.0%) and 32/35 in the top three (91.4%), with 1/35 unknown (2.9%). A 0.05 metal/click margin stopped one additional misclassification. See the [results and limitations](evaluation/RESULTS.md), [per-clip output](evaluation/results.json) and [progress log](PROGRESS.md).

```sh
npm test
npm run test:node-model
npm run test:transports
npm run evaluate
npm run build
npx playwright install chromium --only-shell
npm run test:browser
npm run test:ui
npm run test:static
npm run test:room-load
```

The evaluator writes `evaluation/results.json` by default. To keep the included measurement and write a new file, run `npm run evaluate -- /absolute/path/to/results.json`. The browser test runs the built app, classifies one bundled clip and checks the author export. It also verifies all three room modes and downloads the recorded trials. If Chromium is already installed, set `CUECRAFT_CHROMIUM` to its executable. The [browser run](verification/browser.json) and [scripted room trials](verification/room-trials.json) are included.

The responsive UI test serves the production build under `/cuecraft/` and exercises the actual browser worker, manual confirmation, manifest downloads, event gaps, unreadable audio and one completed trial per mode at 1440, 900 and 390 px. To reproduce the 1440 and 900 px PNGs, run `CUECRAFT_SCREENSHOTS=../screenshots npm run test:ui`. The screenshot test fixes the room's random door choice and performs real timed door selections. The count in each PNG comes from those selections. The first PNG in each set is taken before any playtest runs.

The static distribution test uses Python 3's `http.server` under `/a/b/c/` and checks the file size limit, the fixed Doorway amber palette, absence of palette controls, all three playtest modes, CDN and model requests, and classification after a simulated CDN failure. Run `npx playwright install webkit` and `CUECRAFT_TEST_WEBKIT=1 npm run test:static` to also verify the three modes, MP3 classification, and the Ogg decoding message in headless WebKit.

## Assets, dependencies and limits

Browser classification requires access to the jsDelivr CDN and public Hugging Face model downloads. CueCraft processes the audio locally without uploading it.
`npm run build` writes `dist/THIRD_PARTY_NOTICES.txt` with notices for the shipped code and sound assets and identifies runtime downloads.

CueCraft uses the quantized ONNX conversion `Xenova/clap-htsat-unfused`. The conversion's README declares `base_model: laion/clap-htsat-unfused`, and the original Hugging Face model card declares `license: apache-2.0`. [Pinned Xenova README](https://huggingface.co/Xenova/clap-htsat-unfused/blob/c28f2883575e590e04d3146ff0713c2448d691ba/README.md) · [LAION model card](https://huggingface.co/laion/clap-htsat-unfused)

The game uses `impactWood_medium_001.mp3`, converted from Kenney Impact Sounds and played three times. Its original [License.txt](public/audio/License.txt) ships alongside it. The evaluation ships unchanged Ogg files and the original licenses for [RPG Audio](evaluation/audio/rpg-audio/License.txt), [Interface Sounds](evaluation/audio/interface-sounds/License.txt), [Sci-Fi Sounds](evaluation/audio/sci-fi-sounds/License.txt) and [Impact Sounds](evaluation/audio/impact-sounds/License.txt). All four licenses are CC0. The [evaluation protocol](evaluation/protocol.json) records the official pack pages and source ZIP hashes.

The Sounds demo bundles `footstep09.mp3`, converted from `Audio/footstep09.ogg` in Kenney RPG Audio (CC0). The source Ogg and bundled MP3 SHA-256 digests each differ from all 35 evaluation clips and all 39 clips from the earlier experiment. On the bundled MP3, Chromium's CueCraft worker ranked **Footsteps** first (0.439106) and **Door knock** second (0.322505) using the app's category catalog. The cosine similarity gap was **0.116601**, above 0.05. [Kenney RPG Audio](https://kenney.nl/assets/rpg-audio) · [Bundled MP3](public/audio/rpg-audio/footstep09.mp3) · [Original License.txt](public/audio/rpg-audio/License.txt)

The room illustration (`room.webp`) was generated with ImageGen, the AI image tool used during development, and encoded as WebP. CueCraft renders the door labels and cues over the image. [Room illustration](src/room.webp)

<details>
<summary>Room illustration prompt</summary>

```text
Create one raster background for CueCraft, a three-door accessibility playtest. The attached C3 wireframe is a composition reference for ONLY the interior room picture; exclude all its interface and labels. Create an ultra-wide, grayscale, realistic 3D game environment, exact front-on level camera, straight horizontal back wall, side wall returns only at far edges, subtle crown and base moulding, stained timber floorboards. Exactly THREE equally sized, identical closed paneled wooden doors with round knobs and simple squared frames. Their centers are at approximately 23%, 50%, and 77% of the image width, with all door tops and bottoms aligned. Compose the space tightly: door tops at roughly 20% and bottoms at 89%, all three full frames visible. The final crop is 2.65:1 landscape; if generated taller, preserve this composition inside the central wide band. Soft overhead illumination, bright enough to see all three doors, readable midtone graphite and silver values, restrained atmospheric shading and realistic wood/plaster detailing. The result should resemble the clean reference scene with slightly refined game asset polish. No lettering, number plates, captions, UI, graphics, icons, people, or other objects.
```

</details>

Install the public npm packages through the lockfile. There are no pip package requirements.

The table was generated from the direct runtime and development entries in `package-lock.json`. Versions come from the lockfile and licenses from each installed package’s `package.json` `license` field. Missing entries are shown as `unknown`.

| Package | Scope | Locked version | License | Used for |
| --- | --- | --- | --- | --- |
| `@huggingface/transformers` | Runtime | 3.8.1 | Apache-2.0 | CLAP preprocessing and ONNX inference |
| `@modelcontextprotocol/sdk` | Runtime | 1.32.2 | MIT | MCP tools over stdio |
| `@wasm-audio-decoders/ogg-vorbis` | Runtime | 0.1.20 | MIT | Ogg Vorbis decoding in Node |
| `ajv` | Runtime | 8.20.0 | MIT | JSON Schema validation |
| `zod` | Runtime | 4.6.7 | MIT | MCP input schemas |
| `playwright` | Development | 1.61.0 | Apache-2.0 | Headless browser verification |
| `vite` | Development | 7.3.1 | MIT | Local development server and browser build |

CueCraft is for short, isolated game effects with confirmed permission. Long or mixed tracks are outside its scope. It accepts no microphone input. Keep voice and everyday-life recordings outside the tool. The small benchmark uses labels from asset names, and metal impacts are frequently confused with UI clicks. Browser verification covers headless Chromium and Playwright's WebKit build on Linux and macOS; Safari on physical devices and Windows shells are the next environments to check. Scores for the same sound can differ by browser engine and machine, and the order below the top-ranked category can change, so listen and check the top suggestions in your own environment. Playtests with deaf and hard-of-hearing players, and players who play muted, are the next step for validating the tool and the room comparison.
