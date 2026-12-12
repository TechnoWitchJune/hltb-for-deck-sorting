# Builds to install

A place to move an installable zip to a machine that can reach the Deck. Not
part of the plugin.

| Zip | Contains |
| --- | --- |
| `phase20-playbar-above-steams-bar.zip` | Phase 19's flicker fixes, with the play-bar strip visible again. **Install this one.** |

The flicker is fixed, confirmed on a device. Phase 19 did hide the play-bar
strip, though: it took `z-index: 1` off that layout, and among positioned boxes
that all leave z-index alone it is document order that decides what paints on
top -- the panel is spliced in *before* the block holding the Play button, so the
strip ended up underneath Steam's own bar.

That one line is back, on that one layout. It is the safest of the four phase 19
changes to put back, because the CSS layer story was the least supported of
them: `default` flickered too, and that layout never had a transform or a
z-index. What is *not* back is the transform that used to sit on the same box --
a z-index makes a box a stacking context, and it is the pairing of the two that
earns it a compositing layer. If a flicker ever returns, that line is the first
thing to try removing, at the cost of the strip disappearing again.

## The flicker on pressing Play

That the flicker survived `default` -- the one layout with no transform and no
z-index in it -- is what ruled out the explanation the previous build was built
on, and pointed at three causes that have nothing to do with which style is
selected. All four are fixed here:

1. **The stylesheet was inside the panel.** It was a `<style>` element returned
   by the component, so it entered and left the *document* every time the panel
   was unspliced and respliced from Steam's page. Adding or removing a
   stylesheet invalidates style for the whole document, and it was landing on
   the frames Steam uses to animate the launch overlay. It is now installed once
   at plugin load and removed on dismount; nothing a render does can touch it.
2. **A render that did not recognise the page dropped the panel.** The splice
   looks for a specific block below the artwork, and when it could not find one
   it logged and left the panel out of the array entirely -- so React unmounted
   it and mounted it again on the next render that did match. Pressing Play is
   exactly the kind of render that changes that page's shape. The panel is now
   appended instead, so it can be in the wrong place for a frame but can never
   blink.
3. **The page component was handed to React as a new type every render.** The
   helper that wraps it marks the *element* as wrapped rather than the component
   the element points at, and Steam builds a fresh element every render -- so the
   mark was never seen and the component was cloned again every time. React
   compares types by identity, so it was unmounting and rebuilding the entire
   hero view on every render of the page, launch or not. The clone is now made
   once and reused.
4. **Every layout but `default` asked the compositor for a layer** inside that
   hero view, through a `transform` on the stats list and a `z-index` on two of
   the containers. Every one of those was a static offset, so they are insets
   and relative positions now: identical pixels, no layer. This is the one the
   previous build was aimed at, and on its own it was not enough -- and the
   play bar's `z-index` turned out to be needed for a different reason, so it is
   back as of phase 20. See the top of this file.

The thing to check next is that nothing *moved*: the
offsets in 4 were rewritten in a different CSS property, and the play bar's
wordmark and clock nudges in particular are worth a look.

The sort page has a **Space below the header** slider, defaulting to 110px.
Deriving that from the height Steam publishes was tried and did not clear the
header, so it is simply a number you can set.

## Reporting the non-Steam artwork problem

Artwork for non-Steam games has now failed twice, and both fixes were aimed
blind. Rather than guess a third time, set **Artwork** to **Artwork
diagnostics** and filter the list to a non-Steam game that has custom art. Each
row then reads something like:

    shortcut · icons 1 · caps 0
    ...rid/1234567890p.png

That is: whether Steam reports it as a shortcut, how many icon and capsule URLs
came back, and the tail of the first one. Report a line or two for a game whose
custom art is missing. `caps 0` means no URL was produced at all and the
problem is in the lookup; a URL that is present but shows nothing means the
path is real and the client will not serve it, which is a different fix.

Two notes on the play bar. The wordmark is an *approximation* of HLTB's logo —
their real one is a branded asset in a licensed typeface, and a plugin bundle
has no way to ship or fetch a font, so it uses a heavy condensed stack with
tight tracking instead. The clock is `react-icons`' outline clock rather than
the linked SVG: already a dependency, already tree-shaken to the single icon,
so no new asset and no request at render time.

If capsule art is still blank for most games, that is worth reporting rather
than living with: the fallback chain now covers every wide-image source the
client exposes plus Steam's own resolved asset URLs, so blanks would mean the
art is reachable only through a route none of the typings describe.

The Play bar style starts at the plugin's anchor point, immediately below the
artwork. Nothing in a plugin can measure where the play-time block ends or the
settings button begins — both move with the window size and the length of the
recorded play time — so use **Move strip left/right** and **Move stats
up/down** to slide it into the gap, and **Space between rows** (now negative as
well as positive) to squeeze it narrower. Set **Background opacity** to 0 so it
reads as part of Steam's bar rather than a panel over it.

Note that the clean layouts previously took their inset from a hardcoded
`5px 35px` on the list. That is now the padding setting, which defaults to
14px, so those layouts will look a little different on first run until you set
padding where you want it.

The sort/filter page has an **Artwork** dropdown: icons (default), capsules, or
none. Capsule art comes from Steam's own cache, so a game Steam has no
landscape image for shows an empty slot rather than a broken one.

The collection dropdown appears on the sort/filter page only if you have your
own Steam collections, and lists each with its game count. Pick one and sort by
main story to get a backlog in play order.

The footnote under the list totals all four HLTB times across the whole
filtered set — not just the rows drawn so far, since "show more" is only a
rendering cap. Each line carries its own game count, because HLTB's coverage
differs per stat: a completionist total over 40 of 200 games is a different
claim from a main-story total over 180, and a backlog estimate that hides that
is worse than none.

Press **Fetch all data** and let it run. If anything goes wrong the line under
the button now says *why* — "could not reach HowLongToBeat" with a reason, kept
separate from "no data found" — and a failed lookup can no longer overwrite
times that are already cached.

`npm run test:live` asks the real site for three games whose answers are known
and checks the client gets them. Run it first whenever fetching appears broken:
it separates "HLTB moved again" from anything in this plugin, in one command.

Decky → Settings → Developer → Install plugin from ZIP. It replaces any
existing install, because the folder name is the same.

Includes `dist/index.js.map`, so if something does throw, the stack trace names
real files and lines in `src/` instead of offsets into a 7000-line bundle.

## What the earlier builds established

Seven bisect zips used to live here. They are gone because the question they
were narrowing is answered, and all of them were built for a load path this
plugin no longer uses. The conclusion, which is worth keeping:

There were **two independent faults**, which is why fixing either one alone
looked like it had failed.

1. **decky-frontend-lib 3.25.0 killed the Steam client outright.** Installing
   with `npm` ignored `pnpm-lock.yaml` and pulled 3.25.0, whose `class-mapper`
   module runs at import time and walks every webpack module in SteamUI,
   reading every property of each. 3.23.1 has no such module, which is why
   upstream's released build worked and the same source rebuilt did not.

2. **The plugin was being loaded as a legacy IIFE, not as an ES module.** Decky
   decides this from the `type` field of the *installed* `package.json`:
   `PluginWrapper` sets `load_type` to `ESMODULE_V1` only when it reads
   `"type": "module"`, and otherwise falls back to `LEGACY_EVAL_IIFE`. This
   project had no `type` field, so it always got the legacy path, where the
   loader publishes neither `SP_JSX` nor `DFL`. That single missing line is
   what made every attempt to externalise `react/jsx-runtime` fail, and it is
   why bundling React's own CommonJS jsx-runtime instead threw
   `Cannot read properties of undefined (reading 'ReactCurrentOwner')` while
   initialising.

Both are fixed at the root rather than worked around: `@decky/ui` is no longer
bundled at all, so there is no per-plugin module walk to go wrong, and the
build emits a real ES module that the loader evaluates on the modern path. See
the notes in `package.json` and `rollup.config.mjs`.

## Before reporting a failure

`npm test` now evaluates the built bundle with the globals the loader
publishes, runs `definePlugin`, and renders both screens. If it passes and the
device still fails, the cause depends on something only a real client has --
Steam's React, its module registry or its component library -- which is useful
to know and worth saying in the report.
