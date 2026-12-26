# Wes A., n of 1: Phase 1 study and direction

Phase 1 is study only. Nothing here is deployed: `scripts/build.py` never reads `design/`. The prototype in `design/prototype/` is throwaway code that later phases rebuild properly.

The one-line idea: a black gallery where an old computer desktop and a library meet, drawn from Wesley's life, now arranged as a centered link-in-bio column with the tech visuals as the strongest thing on the page.

## Wesley's decision

Wesley chose **Direction B (one ink)** as it stands. Later phases build B:

- Spines in bone and gray from cover lightness; bone outlines, square cards, monospace name.
- The whole shelf scrolls sideways inside the Reading card; there is no separate shelf room. (Since Phase 8 it is a 3D shelf, below.)
- The open book shows its cover only as glyphs in the field, with no cover image.
- The camera toggle stays, labeled `camera off` / `camera on`.
- Card order under Spotify: Reading, then Building.
- The Building card is hidden while there are no public repos (`data/github.json` empty).
- Dec 23: under the cards sits a loading emblem instead (braille spinner and a bar that stops one segment short and blinks), linking to Wesley's Roblox profile without naming it. The circuit drawing now bounces like a DVD screensaver; the dotted-grid drawing is gone.
- Spines are not marked with Wesley's own Goodreads shelves, for now.

## Layout rules for every later phase

Wesley's direction update (it wins over the original plan wherever they disagree). Phases 2 to 5 must follow these:

1. **The first iPhone screen is a centered link-in-bio column.** Top to bottom: `Wes A.`, `@wsandrsn`, a row of round icons (GitHub, Goodreads, Spotify), then a few cards. The link-in-bio template was used for layout only. No copy from it, and no words of Wesley's unless he writes them.
2. **The tech visuals are the strongest thing on the page.** The ASCII field plus a blob-tracking layer in the TouchDesigner spirit (tracking boxes with IDs, trails, coordinate readouts) move behind and around the column.
3. **Tracking is safe by default.** It follows motion from the page itself and from visitors' fingers. There is no camera until a visitor taps an explicit camera toggle. Camera frames stay on the device, in memory, and are never recorded, saved or uploaded. The camera stops when the toggle is tapped again or the page is hidden.
4. **Spotify has its own featured card near the top of the column.** Today it links to Wesley's Spotify profile. If he adds playlist links to `[spotify] playlists`, the card becomes a tap-to-load player (the Spotify frame loads only after a tap, as now).
5. **Cards are dark and semi-transparent** so the visuals show through, and their text stays crisp: no blur, no transforms on text, plain solid type over a dark wash.
6. The original four parts still apply, inside this layout: the field re-forms into an opened book's cover, original pixel-art icons and file names, the shelf of cover-colored spines, and retro windows for anything with more than one item.

## What I took from each reference

**The collage** (`collage.jpg`). A black occult blueprint sheet in the middle, a circuit-trace "T" in a black box on the right, and ink spires and filigree in white on the left, joined by red arrows. What I take: the field's vocabulary is already this (rings, traces, spires); the red arrows say the parts are one diagram, so labels and lines can connect things. White ink on black, and black ink on white, both belong.

**decayingsun** (`decayingsun-profile.jpg`, `decayingsun-grid.jpg`). A real-time TouchDesigner artist. The grid shows red wireframe scans, a green line face, blue vertical glitch streaks, a grid of pixels under a CRT filter, VHS color smearing, mixing panels with green outlines. What I take: motion is the content; color is saturated but appears in bursts on black; the glitch is a transition, not a constant; small UI chrome (readouts, frames) sits right on top of the image. The tracking boxes with IDs belong to this world.

**Pixel file icons** (`pixel-file-icons.jpg`). An old file explorer: chunky pixel icons in pink, purple and cyan with hard black outlines and dithered shading, lowercase file names with extensions under each one. What I take: the palette (pink, violet, cyan on black), the 1px outline, and the file name under each thing (`shelf.lib`, `repos.dir`). Every icon in the prototype is drawn from scratch on a 24 or 12 pixel grid; none are traced.

**The black editorial gallery page** (`black-gallery-page.jpg`). Framed photographs floating on black, a serif capital wordmark, tiny tracked capitals for labels, vertical type down the right edge, numbered pagination, a lot of black around each object. What I take: serif titles for things that are objects (books, repos), tiny tracked capitals for labels and facts, vertical captions on the edge of open views, and the restraint.

**The link-in-bio template** (`link-in-bio-template.png`). A centered column: round picture, name, handle, a short line, a row of round icons, then large rounded cards. What I take: the order and the centered column only. The round picture becomes the tracker's lens (below), not a photo. No copy, color or picture from it.

**Blobtracker** (`Blobtracker-main.zip`, MIT, Copyright (c) 2026 Abhishek Jawahar). A one-file camera blob tracker: frame differencing, dilation, flood fill into blobs, nearest-centroid matching for stable IDs, trails, corner-tick boxes, overlap warnings. What I ported, into `prototype/tracker.js` with its notice and `prototype/licenses/blobtracker-LICENSE.md`: the four pipeline steps and the box style. What I left out: recording, saving, downloading, camera switching, the math overlays and sliders. The difference that matters: here the tracker watches the field's glyph grid (a few thousand cells) instead of video pixels, so it costs almost nothing.

The dithered hands with a retro window are left out, as Wesley asked.

**aloglu/bookshelf** (MIT). What a visitor sees: the shelf, each spine colored from its cover, thick by page count (`max(18, min(80, pages * 0.085 + 7))`), tall by title length with a small per-book wobble and a taller hardcover; tapping a spine slides it out and opens the book to its cover and title page with previous and next. Everything else (server, sign-in, adding books, notes, statistics, settings, wood) is owner-only and stays out. The prototype uses those formulas; Phase 3 ports the code with its notice.

## How the tracker works

- **Page motion:** each frame the field reports what every cell shows (pulses running along traces, sparks, the plot-in on arrival, glitch tears). Cells that changed enough become blobs.
- **Finger motion:** touches and drags are painted into the same grid for a moment, so a finger gets its own box, ID and trail.
- **Camera (opt-in only):** a round `camera off` button at the bottom right. Tapping it asks the browser for the front camera (video only, 320 x 240). Frames are shrunk to the glyph grid, differenced, and thrown away. Nothing is drawn from the camera except boxes; nothing is recorded or sent anywhere. Tapping again, or leaving the page, stops every camera track.
- **The lens:** the round spot at the top of the column (where a profile photo would go) is a small radar: a crosshair, tick ring, a dot for each tracked blob, and the lead blob's ID.
- **Calm:** about 20 updates a second, at most 9 boxes, paused when the page is hidden, off under reduced motion. It draws on one 2D canvas, so there is still only one WebGL context.

## The two directions

Both use the same column, field and tracker. They differ in color and in where the shelf lives.

| | A: true color | B: one ink |
|---|---|---|
| Spines | each book's real cover color | cover lightness only, in bone and gray |
| Accents | pink round icons, violet and cyan, rounded cards | bone outlines, square cards |
| Name | serif capitals, tracked wide | monospace, as typed |
| Shelf | a strip of the newest spines in the Reading card; tap for the whole shelf by year (`#shelf`) | the whole shelf scrolls sideways inside the Reading card |
| Open book | cover image on the title page, field re-forms into the cover in its colors | no cover image; the cover exists only as glyphs in the field |
| Tracker | cyan boxes, pink trails | bone boxes and trails |

### Direction A: true color

![Direction A](screens/sheet-a.png)

### Direction B: one ink

![Direction B](screens/sheet-b.png)

All screenshots, at 390 x 844 and 430 x 932, are in `design/screens/` (`a-*` and `b-*`). Also there: `a-5-book-no-cover-*`, a book without a cover, where the field draws a framed title instead. Screens 1 to 5 are Playwright WebKit with touch; the camera screens use Chromium's built-in fake camera, because WebKit in Playwright has none.

## What the page says

Only `Wes A.`, `@wsandrsn` (both from Wesley), what the feeds provide (titles, authors, counts, dates, repo names), and the section words already on the live site (`Listening`, `Reading`, `now`, `finished`, `Building`, `more on Goodreads`). Two pieces of interface text are mine and Wesley may want to reword or remove them: the camera toggle's `camera off` / `camera on` label and its screen-reader label. The prototype also shows `PROTOTYPE A/B` and a sample-repos notice, which never ship.

## What I'd cut

- The lens, if the column feels busy. The tracker on its own carries the idea.
- Coordinates on every box. One readout on the lead box may be enough on a phone.
- The A strip label `shelf.lib` inside the card; the round Goodreads icon and the card already say it.
- Overlap warnings, unless boxes collide often enough to read as a feature.
- The desktop of floating file icons from the first plan: the round icons and the cards replace it. File names live on in `repos.dir` and window titles.

## Open questions for Wesley

1. A or B, or a mix (for example A's true-color spines with B's shelf inside the card)?
2. The camera toggle: keep it, and is `camera off` the right label? Instagram's in-app browser may refuse the camera; if so, the toggle can hide itself there. This needs the Phase 5 phone test.
3. Should your own Goodreads shelves mark spines (for example the one you call "transformative")?
4. Which cards, and in what order, below Spotify: Reading then Building, as shown?
5. The live repo list is empty today (`data/github.json`), so the repos window shows test fixtures. Is that expected, or should a repo be public first?

## Why each visual is there

Phase 6 audited every visual element on the page, removed decorative clutter, and tied each remaining visual and motion choice to perception and attention research:

| Visual or behavior | What changed in Phase 6 | Research basis |
|---|---|---|
| Removed `.lnk` floating link tiles, parked drawings off the column, hid zero blueprint labels (`LV.0`, `PG.0`), capped tracker to 3 visitor-only boxes with no ID/xy labels on phones, replaced eye glyph with aperture lens | Cut redundant icons, stopped page-driven motion from spawning boxes over text, parked drawings in side margins on desktop and in the bands above the name and below the cards on phones, hid empty counters, removed all eye motifs | Feature congestion and visual clutter degrade target saliency and slow visual search (Rosenholtz, Li & Nakano 2007, *Journal of Vision*) |
| Overscanned two-layer ASCII field with rings and axes running off all four edges, two-layer motion parallax on scroll and drag, small name against the field | Split the field into far (0.35x) and near (1.0x) depth layers extending past every viewport edge so the diagram reads as larger than the screen, with `Wes A.` scaled down to 18 px against it | Awe is elicited by perceived vastness paired with a need for accommodation (Keltner & Haidt 2003, *Cognition and Emotion*) |
| 3-level self-similar fractal circuit traces (the fractal spires were removed on Dec 21, 2026, at Wesley's request) | Replaced random thorns and single-step traces with 3-level recursive branching (`depth = 0, 1, 2`, scale ratio 0.56 to 0.58) so structures repeat across scales | Visual preference and physiological fluency peak for mid-complexity fractals around box-counting dimension D = 1.3 to 1.5 (Spehar et al. 2003, *Computers & Graphics*; Taylor & Spehar 2016) |
| Arrival looming pulse from behind the name, then at most one sudden event every 6 to 10 seconds | Removed 9 Hz cell flicker and constant popping dust; added a single expanding wavefront behind `Wes A.` on arrival, followed by one sparse event (trace pulse, tip spark, or brief tear) every 6 to 10 s | Abrupt onsets and expanding (looming) motion capture involuntary attention, whereas constant noise or receding motion does not (Yantis & Jonides 1984, *JEP:HPP*; Franconeri & Simons 2003, *Perception & Psychophysics*) |
| Blueprint assembly out of noise (~1.5 s on arrival) and book cover glyph morph | On load, scattered ASCII noise coalesces cell-by-cell into the recognizable blueprint within 1.5 s; opening a book still morphs the field into its cover | Aesthetic liking rises when a hidden or indeterminate pattern resolves into a recognizable form, the "aesthetic aha" (Muth & Carbon 2013, *Acta Psychologica*) |
| Single-playlist Listening card showing the playlist's own name and cover art, playing only on tap | When `data/spotify.json` has one playlist, the Listening card displays its real title and local cover art directly instead of a generic folder label, and loads the Spotify player only after a tap | Partial, specific information creates an information gap that motivates exploratory action (Loewenstein 1994, *Psychological Bulletin*) |

### Measured box-counting fractal dimension (D)

Measured in Phase 6, while the field still had the spires. On Dec 21, 2026, at Wesley's request, the spires, the floating spires drawing and the floating plate rosette were removed. The hidden extra link moved to the circuit drawing.

Captured from the settled WebGL `#art` canvas (foreground UI hidden, `devicePixelRatio = 2`, grayscale luminance threshold 32/255, dyadic box sizes 2, 4, 8, 16, 32, 64, 128 px, least-squares slope of `log N(eps)` vs `log(1/eps)`):

- **390 x 844 (iPhone):** `D = 1.340`
- **1280 x 800 (desktop):** `D = 1.340`

Both fall within the Spehar et al. (2003) / Taylor & Spehar (2016) mid-complexity peak of `D = 1.3 to 1.5`.

## Phase 8: the 3D shelf

Wesley's reference is his own `goodreads-shelf.html`. He wants its format as the page's differentiator, with everything else left as it is.

**Taken:** the `Shelf()` engine. Each book is a box of separately placed sides on one perspective stage; the picked book eases round to face out while the others stand spine out; drag and swipe with momentum and snapping, a sideways wheel, arrow keys and arrows; a tap brings a book forward, a second tap opens it; enough books go round as a ring.

**Left out:** its colored woodcut covers, web fonts, Goodreads widget, saved data, shadow DOM, header, tabs and dialog.

**Fitted to this page:**

- The picked book rests 12 degrees off straight, so a sliver of its spine keeps it reading as a solid book. The reference tilts it sideways instead; here it stands level on the card's rule.
- Books keep their own heights and thicknesses (title length and page count, as before), so the row still looks like his shelf and nobody else's.
- Covers are printed in the page's ink. When a book opens, the ink print fades to the real cover during the flight, and back on the way home.
- A cover of an unusual shape (a square one) is shown whole on a band of its spine color, so no title is cut off.
- While a book is open its place on the shelf is empty, and stepping through books in the reader moves the shelf along behind it.
- In red, cyan and paper, spine lettering is held to the same 4.5:1 contrast the build uses for bone.

![The shelf on a phone](screens/phase-8-shelf-390x844.png)

![A book turning](screens/phase-8-turning-390x844.png)

## Constraints carried forward

- Python and Jinja2, plain JavaScript and CSS, no npm, bundler or framework.
- One WebGL context; the tracker and the shelf use 2D canvas or DOM.
- No new network calls at page load; Spotify loads only after a tap; the camera starts only after a tap and never leaves the device.
- Strict CSP, no inline scripts or styles. A camera adds `media-src` for the stream if needed, nothing more.
- `dvh` or `svh`, safe areas, 44 px tap targets, nothing behind hover, reduced motion, a no-JavaScript list of books and links, the existing no-WebGL fallback.
- Keep the MIT notices of Blobtracker and Bookshelf at the top of every ported file and in `THIRD_PARTY_NOTICES.md`.
- Every title and number comes from the feeds. No invented words.

## Running the prototype

```
python -m http.server 8765 --bind 127.0.0.1          # from the repo root
open http://127.0.0.1:8765/design/prototype/index.html?d=a   # or ?d=b
python design/prototype/make_data.py                  # rebuild data.js from data/goodreads.json
python design/prototype/shoot.py                      # retake the screenshots
python design/prototype/sheet.py                      # rebuild the two sheets
```
