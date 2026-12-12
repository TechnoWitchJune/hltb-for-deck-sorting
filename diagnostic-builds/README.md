# Builds to install

A place to move an installable zip to a machine that can reach the Deck. Not
part of the plugin.

| Zip | Contains |
| --- | --- |
| `phase18-no-launch-flicker.zip` | Everything so far, and the stats panel no longer reacts to a game launching at all. **Install this one.** |

The panel used to hide itself while a game started up. It does not any more,
because toggling a composited element at the moment Steam animates the launch
is what made the screen blink, and there is no cheap version of that toggle.
Steam's launch screen covers the page anyway, so nothing is gained by hiding.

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
