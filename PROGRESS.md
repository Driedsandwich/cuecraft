# CueCraft progress

Times are JST (UTC+09:00). The build started at 2026-11-26 15:11:43 JST.

| Time (JST) | Result |
| --- | --- |
| 15:15:40 | Fixed 35 evaluation labels, candidate prompts, thresholds and audio SHA-256 digests before inference. Compared the audio hashes with all 39 files from the November 20 run. |
| 15:18:04 | The Node test ran CLAP on a Kenney Ogg. Footsteps ranked first (0.3808), and a threshold of 1 returned unknown. |
| 15:18:20 | Evaluated all 35 effects on Node CPU. Baseline top 1 was 21/35 and top 3 was 32/35. The metal/click rule stopped one additional error. |
| 15:23:56 | Headless Chromium ran real CLAP in a browser worker from the production build. It ranked footsteps first and downloaded a manifest after author confirmation. |
| 15:25:53 | Exercised all three room modes in Chromium, including timed caption removal, correct and wrong choices, a full 15-second timeout, and JSON download. |
| 15:29:05 | Wrote the English README with setup, permission and study limits. A fresh npm ci from the lockfile completed successfully. |
| 15:29:51 | Verified both HTTP endpoints and both MCP stdio tools on a fresh install, with real CLAP drafts and manifest checks. Retested Node and the unknown threshold. |
| 15:32:24 | Verified first-use classification, local clip preview and confirmed export in Chromium with a fresh Vite development cache. |
| 15:33:38 | Passed the final production build and both Chromium smoke tests. Checked the handoff for source, results, licenses and evidence. |

## Web prototype

Started at 2026-11-26 15:41:07 JST.

| Time (JST) | Result |
| --- | --- |
| 15:41:14 | Copied the prior CueCraft core into the workspace. |
| 15:49:22 | Added the three views, room artwork, grayscale styles, and real per-mode playtest totals. |
| 15:55:28 | Passed the prior core, Node model, HTTP, MCP and Chromium tests. Reproduced the 35-clip evaluation totals. |
| 15:55:28 | Passed the new end-to-end run at 1440, 900 and 390 px, including local inference, manifest export and three completed room modes. |
| 16:04:54 | Passed the final production build and all Chromium regression and responsive tests. The minimum checked palette text contrast was 6.60:1. |
| 16:04:54 | Captured ten states at each of 1440 and 900 px, including visible cues during the trial and all three real trial outcomes. |
| 16:06:44 | Ran the delivered dist with a plain HTTP server on a 390 px touch viewport. Verified room input and local CLAP. Checked the Unknown badge and review lock in Chromium with a stricter test cutoff. |
| 16:06:44 | Verified the 20 PNGs and the final handoff. The package excludes node_modules, model weights, and caches. |

## Palette design

Started at 2026-11-26 16:08 JST.

| Time (JST) | Result |
| --- | --- |
| 16:11 | Copied the web prototype and set the grayscale value ladder before choosing the three cue colors. |
| 16:14 | Built the palette switcher with URL selection and preserved the original grayscale as palette 0. Passed the core and Node model tests. |
| 16:15 | Passed both transport tests. Repeated the 35-clip evaluation with the same protocol, model and aggregate results. |
| 16:22 | Captured the 12 PNGs at 1440 px, including the same completed trial outcomes and real CLAP candidates in all three palettes. Visually checked the grayscale comparisons. Independently checked 72 contrast pairs and 15 lightness gaps with no misses. |
| 16:24 | Passed the Chromium and responsive UI suites against the final production build at 1440, 900 and 390 px. Verified URL and in-session palette switching. |
| 16:25 | Passed the 390 px touch and Unknown checks on plain HTTP and the palette smoke test in Vite dev. Verified the 12 PNGs and staged the source-only handoff. CIEDE2000 and the three color-vision simulations are pending the user's audit. |

## Static distribution

Started at 2026-11-26 16:28 JST.

| Time (JST) | Result |
| --- | --- |
| 16:29 | Applied the four supplied color values and dated the CSS comment. Recomputed all 72 declared contrast pairings. Minimums were 5.68:1 for ordinary text, 13.15:1 for large text and 3.65:1 for non-text indicators. [Contrast table](../../WCAG_CONTRAST.md) |
| 16:29 | Installed locked dependencies with the optional CUDA download skipped and built with the existing Vite `base: './'`. |
| 16:31 | Passed the headless Chromium 156.0.8078.4 run on Python `http.server` at `/a/b/c/index.html`. Verified the initial screen, all three palette buttons, and one run each in sound, muted, and muted with cues. Selected `footstep04.ogg` in the browser file picker, loaded both CLAP weights from public Hugging Face endpoints, and saw Footsteps 0.376, Door knock 0.288 and Cloth rustle 0.135. The audio, worker, runtime module and Wasm resolved under `/a/b/c/`. [Browser record](../../verification/static-verification.json) |
| 16:31 | Classified the same clip in a fresh browser context with `.wasm` served as `application/octet-stream`. Streaming compilation rejected the MIME type and ONNX Runtime retried with an ArrayBuffer. The three candidates matched the plain HTTP run. [MIME test record](../../verification/octet-verification.json) |
| 16:32 | Passed the prior core, Node model, HTTP/MCP, production browser, and responsive UI suites. Reproduced the 35-clip evaluation with the same protocol, categories, rank order and aggregate metrics. Top 1 was 21/35 and Top 3 was 32/35. |
| 16:32 | Rechecked palette URLs and switching in Vite dev. Verified the visual room cue with a 390 px touch viewport and the Unknown badge and hidden review form with a test-only confidence threshold of 1. |
| 16:33 | Verified the delivered `dist/` against the HTTP-tested copy. Its nine files total 22,815,689 bytes (21.76 MiB). |

Serve the contents of `dist/` together over HTTP(S) and open that directory's `index.html`. The first classification needs network access to the public Hugging Face model and its download redirects. Serving `.wasm` as `application/wasm` enables streaming compilation. The other MIME type tested was `application/octet-stream`. The color-vision simulation and CIEDE2000 remeasurement were not verified in this run.

## CDN-backed static distribution

Started at 2026-11-26 16:35 JST.

| Time (JST) | Result |
| --- | --- |
| 16:38 | Switched Vite to ONNX Runtime's external-Wasm entry point and set both `wasmPaths` URLs to jsDelivr at the locked version `1.22.0-dev.20250409-89f8206ba4`. The CLAP model uses the same public Hugging Face revision. |
| 16:40 | Passed the core, Node model and HTTP/MCP suites. The 35-clip evaluation reproduced all ranks, decisions and aggregate metrics. Top 1 was 21/35 and Top 3 was 32/35. Rechecked all 72 declared palette contrast pairs. |
| 16:43 | Rechecked both production browser tests and the responsive UI at 1440, 900 and 390 px. Both Vite development browser tests passed as well. The two jsDelivr assets matched the installed package's SHA-256 digests. |
| 16:44 | Passed the headless Chromium test on Python `http.server` at `/a/b/c/index.html`. Checked the opening screen, palette switches 1–3, and one completed trial per mode. Real CLAP ranked Footsteps 0.376, Door knock 0.288 and Cloth rustle 0.135. Both CDN files returned HTTP 200. Blocking the CDN module produced the connection message, and retrying after unblocking it classified successfully. [Static browser record](verification/static-cdn.json) |
| 16:44 | Rechecked palette URL selection in Vite dev, a visual trial on a 390 px touch viewport, and the Unknown badge and hidden review form with a test-only cutoff of 1. Overriding the CDN Wasm MIME to `application/octet-stream` exercised the ArrayBuffer fallback and preserved the ranking. [Supplemental browser record](verification/static-supplemental.json) |
| 16:45 | Checked the handoff against the tested `dist/`. Its seven files total 1,130,833 bytes (1.08 MiB). The largest is `assets/classification-worker-42qOChhq.js` at 826,288 bytes (0.79 MiB). All files fit the 8 MiB limit. |

## Playtest audio and review labels

Started at 2026-11-26 16:49 JST from the CDN-backed static distribution.

| Time (JST) | Result |
| --- | --- |
| 16:50 | Converted the bundled knock to MP3 and kept the original CC0 license byte-for-byte. The web importer now accepts WAV, Ogg Vorbis, MP3 and M4A (AAC). Scoped the header counts to the user's project, used “unassigned” for the event gaps, and added “Color options for review” to the palette switcher. |
| 16:52 | Passed the core, Node model, HTTP/MCP, production Chromium and responsive UI suites. Reproduced the rankings, decisions and results on all 35 evaluation clips, with 21/35 top-1 and 32/35 top-3. |
| 16:52 | Passed Chromium 156.0.8078.4 on Python `http.server` at `/a/b/c/index.html`. Verified the opening screen, palette switches, three completed playtest modes, all three MP3 knocks starting and ending in Web Audio, and real CLAP upload classification. The pinned jsDelivr files loaded and the classifier recovered after a simulated CDN failure. [Chromium record](verification/static-cdn.json) |
| 16:53 | Passed both browser regression tests with the Vite development server. |
| 16:54 | Passed Playwright WebKit 26.5 on the same deep static path. Web Audio started and completed all three MP3 knocks. Uploaded the MP3 and got Door knock 0.251, UI click 0.203 and Explosion 0.143. A simulated Ogg decode failure produced the requested message. [WebKit record](verification/static-webkit.json) |
| 16:54 | Uploaded and classified WAV, Ogg Vorbis, MP3 and M4A (AAC) in both engines. All four versions of the footstep clip ranked Footsteps first in both engines. [Chromium codecs](verification/codecs-chromium.json), [WebKit codecs](verification/codecs-webkit.json) |
| 16:57 | Rechecked Vite palette URLs and in-session switching, the visual trial at a 390 px touch viewport, ONNX Runtime's ArrayBuffer fallback, and the Unknown badge and review lock with a test-only cutoff. [Supplemental record](verification/static-supplemental.json) |

| 17:01 | Captured three non-silent knocks spaced about 220 ms apart at a virtual PulseAudio output in headless Chromium and headless WebKit. Checked the delivered build against the tested files. The seven files total 1,127,610 bytes. The largest is `assets/classification-worker-42qOChhq.js` at 826,288 bytes. |

The tests ran on Linux. Playback on an iPhone or Mac running Safari was not verified.

## Public repository preparation

Started at 2026-11-26 18:47 JST.

| Time (JST) | Result |
| --- | --- |
| 18:48 | Installed the locked npm dependencies with optional CUDA binaries skipped. Extracted the seven direct versions and SPDX license fields. Checked the upstream model cards. |
| 18:49 | Passed all seven core, Node model and HTTP/MCP tests. Replayed all 35 benchmark clips and reproduced every cosine score, rank, decision and aggregate. Top 1 was 21/35 and Top 3 was 32/35. |
| 18:50 | Selected the RPG Audio CC0 footstep after classifying 26 unused source clips as MP3. Verified the source archive and checked the selected Ogg and MP3 hashes against all 74 benchmark and pilot hashes. Included the original license. |
| 18:52 | Passed deep-path Chromium static verification. Previewed and classified the bundled footstep, completed the three room modes and recovered from a simulated CDN failure. |
| 18:53 | Passed the production and Vite development browser suites and the responsive UI suite at 1440, 900 and 390 px. |
| 18:56 | Rechecked WAV, Ogg, MP3 and M4A uploads in Chromium, palette selection in Vite, touch play at 390 px, the Wasm ArrayBuffer fallback and the Unknown review lock. Checked the relative static assets and reproduced the build byte for byte. |
| 18:59 | Passed the static suite with both Chromium 156.0.8078.4 and Playwright WebKit 26.5. Rechecked all four codecs in WebKit and recorded three non-silent knocks in each engine through a virtual PulseAudio output. |
| 19:00 | Measured the final bundled footstep again through Sounds on Python HTTP at `/a/b/c/index.html`. The top-two gap was 0.116601. The static build has nine files totaling 1,135,680 bytes. Its largest file is 826,288 bytes. |
| 19:01 | Checked ignore rules and scanned the handoff for home paths, email-like strings, credential patterns and names. The handoff audit records matches by location. |

The run details include the footstep provenance, browser scores and static file digests. [Publication verification](verification/publication-prep.json)

Safari playback on physical iPhone and Mac hardware remains unverified.

## Third-party distribution notices

Started at 2026-11-26 20:58 JST from snapshot `3616ff9`.

| Time (JST) | Result |
| --- | --- |
| 20:59 | Installed the locked dependencies with the optional CUDA download skipped. Captured the main and worker Rollup module lists. |
| 21:01 | Confirmed the prebundled code against the published source maps and upstream notices. The Jinja source matches the 0.5.3 npm artifact byte for byte. The CueCraft lock installs 0.5.13 separately. ONNX Runtime Web also embeds ONNX Runtime Common and TensorFlow.js-derived WebGPU code. The original TensorFlow.js version is unverified. |
| 21:03 | Built `dist/THIRD_PARTY_NOTICES.txt` from the production chunks, added the footer link and one README line, and passed both notice checks. The worker, main JavaScript, stylesheet, image and audio files matched the baseline byte for byte. |
| 21:03 | Passed core (4), transports (2), Node model (1), production Chromium browser (2) and Chromium static (1), including deep-path inference and CDN recovery. |
| 21:04 | Passed the Chromium UI suite at 1440, 900 and 390 px (4 tests including the parent test). |
| 21:06 | Passed the Vite development Chromium browser suite (2). Opened the production footer link on HTTP at `/a/b/c/THIRD_PARTY_NOTICES.txt` at 1440, 900 and 390 px and verified one link, HTTP 200 and no horizontal overflow at each width. |
| 21:10 | Matched the esbuild helpers remaining in the ONNX Runtime Web JavaScript to upstream helper source and included the MIT license. The exact upstream esbuild build version is unverified. |
| 21:12 | Repeated the Chromium static suite with the final notice bytes. Confirmed the watch build retains the main and worker entries after an HTML rebuild. |
| 21:13 | Installed the lockfile in a clean copy of the handoff, rebuilt, passed the notice tests and matched the delivered dist byte for byte. |
| 21:14 | WebKit 26.5 was installed and launched with local libraries. Page initialization did not complete within the test environment, so the WebKit playback and inference results are unverified. |
| 21:14 | Verified the source handoff contains no installed dependencies, downloaded weights or caches. The 10 files in dist total 1,178,167 bytes. Extensions are .css, .html, .js, .mp3, .txt and .webp. The largest file is assets/classification-worker-42qOChhq.js at 826,288 bytes, below 8 MiB. |

Run `npm run build && node --test tests/notices.test.js` to repeat the lockfile and notice checks.

## Playtest manifest import and model loading

Started at 2026-11-27 00:32:06 JST from snapshot `e383c8d`.

| Time (JST) | Result |
| --- | --- |
| 00:32 | Verified the fixture checksums and built the baseline third-party notice with the locked dependencies. |
| 00:36 | Added Playtest import and reset controls, literal captions, unused cue counts, validation feedback, and per-trial provenance. Added model loading, ready, failure and Retry states with measured weight bytes. |
| 00:40 | Passed all eight fixed room-load cases on Chromium. WebKit 26.5 launched with the staged runtime libraries and software EGL. |
| 00:43 | Rebuilt `dist/` and passed the third-party notice suite. The notice contents match the baseline apart from the generated JavaScript filenames. |
| 00:44 | Matched both browser SHA-256 paths against Node for 14 input sizes. Passed the core, Node model, transports and production browser suites. |
| 00:44 | Passed the new browser suite with 11 tests, including edited cue export and import, all fixed fixtures, and a blocked jsDelivr runtime followed by Retry and real inference. |
| 00:44 | Passed the static suite on Chromium 149 and WebKit 26.5, both from a deep HTTP path. |
| 00:45 | Passed the responsive UI suite at 1440, 900 and 390 px. The build has 10 files totaling 1,185,214 bytes. Its largest file is `assets/classification-worker-tUJw8f3w.js` at 826,732 bytes. |

## Two cue authoring and room-load round trip

Started at 2026-11-27 05:28:37 JST from the attached repository snapshot.

| Time (JST) | Result |
| --- | --- |
| 05:28 | Verified all eight supplied room-load fixtures and their `SHA256SUMS`. |
| 05:32 | Installed the lockfile dependencies and built the production distribution for browser and notices checks. |
| 05:34 | Added the Sounds → Events → Playtest browser round trip, candidate ranking evidence, WebKit engine selection, and JSON/provenance checks. |
| 05:35 | Passed `npm run test:room-load` on Chromium, including all eight fixed room-load fixture cases and the two-cue authoring round trip (12 tests, 0 failures, 0 skipped). The ranking log records footsteps 0.436 / door_knock 0.324 / explosion 0.262 for footstep09.mp3, and door_knock 0.339 / ui_click 0.199 / explosion 0.190 for impactWood_medium_001.mp3. The exported manifest SHA-256 is `0b5d5fef6a1e0cfb3167eb3c2c50b14a27d6fd29c789b704a886a13ce4f6532c`. |
| 05:50 | Installed WebKit 26.5 and staged its missing runtime libraries under the temporary work directory. WebKit test processes launched, but their pages did not respond before the test timeout; the added round trip did not complete and did not produce a classification ranking. |
| 06:01 | Re-ran Node model and transports sequentially after the first concurrent attempt read the still-downloading text model. Both then passed; the completed model matched the Hugging Face revision SHA-256. |
| 06:04 | Passed core (4), Node model (1), transports (2), Chromium browser (2), responsive UI (4), static Chromium (1), room-load (12), and third-party notices (2). |
| 06:09 | Ran the static suite with `CUECRAFT_TEST_WEBKIT=1`: Chromium passed; WebKit was not skipped, but its test timed out after 200 seconds while the WebKit page remained unresponsive (1 passed, 1 cancelled, 0 skipped). The test log has no last-operation trace. WebKit import/playtest using the Chromium-exported manifest remains unverified because the round trip did not complete. |
| 06:10 | Rechecked the room-load fixture SHA-256 manifest. No application source files were changed. |

## Deployment preparation

Started at 2026-11-28 17:01 JST.

| Time (JST) | Result |
| --- | --- |
| 17:02 | Recorded every computed root CSS custom property before changes and confirmed the production palette values. |
| 17:05 | Removed the palette selector and URL handler, kept palette 0 as the root base, and added fixed-color regression checks. The intentional broken-link check failed as expected. |
| 17:08 | Passed the core, Node model, transport, and production browser suites. |
| 17:10 | Passed the responsive UI contrast checks at 1440, 900, and 390 px (minimum 5.48:1), then passed the deep-path Chromium static test. |
| 17:11 | Passed all eight room-load fixtures, the authored round trip, and the third-party notice suite. |
| 17:13 | Passed the deep-path WebKit static test and the WebKit room-load round trip after preparing its runtime libraries. |
| 17:15 | Captured six Chromium viewports at 1280×800 and 390×844; none had horizontal overflow. Confirmed the shipped component list matches the baseline. |
| 17:18 | Rebuilt the distribution, repeated the final UI and static checks, confirmed all fixture hashes, and verified the manual Pages workflow install step. |
| 17:25 | Confirmed the complete source diff excludes the fixed fixtures, checked the documentation links in the packaged Git tree, and saved the final output manifest and checksum results. |
| 17:29 | Re-ran Chromium room-load against the final build: all twelve checks passed, including the fixed fixture set. |
