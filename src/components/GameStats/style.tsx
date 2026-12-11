/*
  One injected stylesheet for the stats block.

  Sizes and colours come in as CSS custom properties set on the wrapper element
  (see appearanceVars in hooks/useAppearance.ts) rather than being baked in
  here, so changing a font size does not mean re-injecting a <style> tag. Every
  var carries a fallback equal to the value this sheet used before it was
  configurable, so the sheet still renders correctly on its own.
*/
export default (
    <style>
        {`

#hltb-sorting{
    position: relative;
}

.hltb-info {
    background: rgba(14, 20, 27, 0.25);
    position: relative;
    border-bottom: 2px solid rgba(61, 68, 80, 0.54);
    padding-top: 5px;
}

/*
  The bar across the top of the content, above the artwork.

  Anchored by its bottom edge rather than by the top-and-fixed-height it
  used to carry. Those two numbers had to agree with each other and with the
  height of the text inside, so the moment the padding became adjustable -- or
  the labels could sit inline and make the bar shorter -- a fixed height either
  clipped the content or left a band of empty fill under it. Anchoring the
  bottom edge to the top of the wrapper puts it in the same place while letting
  the height follow the content.
*/
.hltb-info-clean-default {
    background: var(--hltb-background, rgba(14, 20, 27, 0.5));
    position: absolute;
    border: none;
    bottom: 100%;
    width: 100%;
    box-sizing: border-box;
    padding: var(--hltb-padding, 6px) 0;
}

/*
  A strip in the play bar, below the artwork.

  The only layout that covers no art: it sits in the band that holds the Play
  button, the play-time block and the settings button, filling the empty space
  between the last two.

  Anchored downwards from where this plugin is spliced into Steam's page --
  which is immediately below the artwork, the same line the top bar is hung
  upwards from. That is the only reference point available. Nothing here can
  measure where the play-time block ends or the settings button begins: both
  move with the window size, the length of the recorded play time, and whether
  the game is installed. So the position is reached with the two offset
  sliders rather than computed, and both default to the anchor.

  The fill comes from the same background colour and opacity settings as every
  other layout, so it arrives as a translucent panel by default. Setting the
  opacity to 0 is what makes it read as part of Steam's own bar rather than
  something laid over it, which is probably what you want here -- the fallback
  below is only reached if the wrapper's variables are missing entirely.
*/
.hltb-info-playbar {
    background: var(--hltb-background, transparent);
    position: absolute;
    top: 0;
    left: 0;
    width: fit-content;
    height: fit-content;
    border: none;
    box-sizing: border-box;
    padding: var(--hltb-padding, 0px);
    white-space: nowrap;
    /* Both offsets on the container, so one transform moves the whole strip. */
    /*
      Its own Y offset rather than the shared text offset, so the strip can be
      dropped into the bar without that also moving the stats inside every
      other layout.
    */
    transform: translate(
        var(--hltb-playbar-x, 0px),
        var(--hltb-playbar-y, 0px)
    );
    /* A row, so the clock can sit beside the stats as a sibling. */
    display: flex;
    align-items: center;
    z-index: 1;
}

/*
  The list carries no transform of its own here. In the other layouts the
  vertical offset is applied to the list; for this one it is part of the
  container's translate above, and leaving both in place would move the strip
  twice for one slider.
*/
.hltb-info-playbar ul {
    padding: 0;
    margin: 0;
    transform: none;
}

/*
  Each stat is its own small stack, so the value and the label can be spaced
  apart and swapped independently of how far apart the stats themselves sit.

  Those were one hardcoded number before, which meant closing the stats up also
  squashed each value against its label. Two controls now: rowGap between
  stats, labelGap within one.
*/
.hltb-info-playbar ul li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--hltb-label-gap, 0px);
}

/* Label above its value. Reverse rather than reordering the markup, so the
   reading order stays value-then-label for anything not looking at pixels. */
.hltb-swap-labels ul li {
    flex-direction: column-reverse;
}

.hltb-inline-labels ul li {
    flex-direction: row;
    align-items: baseline;
}

.hltb-inline-labels.hltb-swap-labels ul li {
    flex-direction: row-reverse;
}

/*
  The HowLongToBeat wordmark, centred over the stats.

  Positioned out of flow so that turning it on does not make the strip taller
  and shift everything else -- the whole point of this layout is fitting a gap
  that is already the height it is going to be.
*/
.hltb-playbar-wordmark {
    position: absolute;
    bottom: 100%;
    left: 50%;
    white-space: nowrap;
    pointer-events: none;
    font-size: var(--hltb-wordmark-size, 12px);
    color: var(--hltb-wordmark-color, inherit);
    /*
      -50% centres it on the strip; the two offsets are the user's, applied
      after, so moving it does not fight the centring.
    */
    transform: translate(
        calc(-50% + var(--hltb-wordmark-x, 0px)),
        var(--hltb-wordmark-y, 0px)
    );
    /*
      An approximation of HowLongToBeat's own wordmark, not the real thing:
      their logo is a branded asset in a licensed typeface, and there is no way
      to ship or fetch a font from inside a plugin bundle. A heavy, slightly
      condensed sans with tight tracking is as close as this gets honestly.
    */
    font-family: 'Trebuchet MS', 'Franklin Gothic Medium', 'Arial Narrow',
        sans-serif;
    font-weight: 700;
    letter-spacing: -0.02em;
}

/*
  The clock sits to the left of the stats as a flex sibling, so it does not
  overlap them at any size. Its offsets are for fine-tuning against the
  neighbouring Steam controls, which this cannot see.
*/
.hltb-playbar-clock {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    color: var(--hltb-clock-color, inherit);
    font-size: var(--hltb-clock-size, 18px);
    margin-right: var(--hltb-label-gap, 0px);
    transform: translate(
        var(--hltb-clock-x, 0px),
        var(--hltb-clock-y, 0px)
    );
}

.hltb-info-absolute {
    position: absolute;
    display: none;
}

.hltb-info-clean {
    background: var(--hltb-background, rgba(14, 20, 27, 0.5));
    position: absolute;
    top: -55vh;
    right: 2.8vw;
    width: fit-content;
    height: fit-content;
    border: none;
    box-sizing: border-box;
    padding: var(--hltb-padding, 0px);
}

.hltb-info-clean-left {
    right: 0px;
    left: 2.8vw;
}

/*
  Vertical layout: a bar up the right edge of the game art, with the stats
  stacked and centred in it.

  Absolute, anchored upwards from this plugin's own wrapper. Fixed positioning
  was tried first, on the reasoning that top/bottom/right would then span the
  viewport and need no magic numbers. On a device it did neither: the bar
  covered the Play/Options bar along the bottom, and the stats sat near the
  bottom of the screen instead of centred. Both follow from the same cause --
  Steam's app page has a transformed ancestor, so a fixed element resolves
  against that box rather than the viewport, and that box is both taller than
  the screen and offset from it. "Centre" was being honoured, just of the wrong
  box.

  So the height is declared rather than derived. The wrapper is spliced in at
  the bottom of the artwork, which is the one measurement of this page that was
  established against a real client, so the bar is hung upwards from there:
  that keeps the bottom edge at the foot of the art and puts the Play bar
  underneath permanently out of reach, whatever the height is set to.
*/
.hltb-info-vertical {
    background: var(--hltb-background, rgba(14, 20, 27, 0.5));
    position: absolute;
    /*
      Hung upwards from the splice point, so the bottom edge stays put and the
      margin insets both ends of the span symmetrically.
    */
    top: calc(-1 * var(--hltb-bar-height, 55vh) + var(--hltb-margin, 0px));
    height: calc(var(--hltb-bar-height, 55vh) - 2 * var(--hltb-margin, 0px));
    right: var(--hltb-margin, 0px);
    width: fit-content;
    border: none;
    box-sizing: border-box;
    padding: var(--hltb-padding, 14px);
    /* Centres the stats in the bar rather than stacking them from the top. */
    display: flex;
    flex-direction: column;
    justify-content: center;
    /*
      Above the hero artwork, but deliberately only just: a large value would
      also put it over Steam's own modals and the Quick Access panel.
    */
    z-index: 1;
}

.hltb-info-vertical-left {
    right: auto;
    left: var(--hltb-margin, 0px);
}

.hltb-info ul {
    list-style: none;
    padding: 5px 35px;
    margin: 0px;
    display: flex;
    flex: 0 1 auto;
}

/*
  A column, as a real flex one rather than the block display with a stray
  flex-direction it used to be -- which did nothing, and meant the gap had
  nothing to act on. That is what lets the row-spacing and offset controls work here as
  well as in the vertical bars.
*/
.hltb-info-clean ul {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    flex: 0 0 auto;
    padding: 0;
    margin: 0;
    transform: translateY(var(--hltb-text-offset, 0px));
}

/*
  The top bar is a row, so the spacing control separates the four stats.

  The horizontal inset is kept at the 35px this layout always had: the padding
  setting drives the bar's height here, and spending it on the sides as well
  would let the outermost stats drift to the screen edges at a low value.
*/
.hltb-info-clean-default ul {
    padding: 0 35px;
    margin: 0;
    transform: translateY(var(--hltb-text-offset, 0px));
}

/*
  Spacing is a margin on every item after the first, not a flex gap.

  A flex gap cannot be negative, and the horizontal layouts need to close up
  between the four stats right up -- past zero, to overlap -- to fit a narrow
  slot. A margin takes any value, so the one control covers tightening and
  loosening instead of bottoming out at "touching".
*/
.hltb-info-vertical ul li + li,
.hltb-info-clean ul li + li {
    margin-top: var(--hltb-row-gap, 2px);
}

.hltb-info-clean-default ul li + li,
.hltb-info-playbar ul li + li {
    margin-left: var(--hltb-row-gap, 2px);
}

/*
  Value and label on one line, instead of the label sitting under the value.

  Only reachable from the default top bar, where the stats are side by side and
  the stacking is what makes the bar tall. The per-row display is also set
  inline from GameStats, so that value has to agree with this -- see the note
  on rowDisplay there.
*/
.hltb-inline-labels ul li {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: var(--hltb-label-gap, 6px);
    white-space: nowrap;
}

/*
  flex is reset as well as the gap. .hltb-info ul sets a shrinkable flex for
  the horizontal default layout, and leaving it in place here lets the list
  shrink below its content height inside the bar, which pushes the rows out of
  the centre they are supposed to sit in.
*/
.hltb-info-vertical ul {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    flex: 0 0 auto;
    padding: 0;
    margin: 0;
    list-style: none;
    /*
      Shifts the block off centre, by the user's offset. A transform rather than
      a change to the centring, so 0 keeps meaning exactly "centred" whatever
      the height of the bar or the block, and so moving it costs no layout.
      Where the stats should sit depends on the artwork behind them, which
      differs per game and is not something this plugin can see.
    */
    transform: translateY(var(--hltb-text-offset, 0px));
}

.hltb-info ul li {
    text-align: center;
}

/*
  Each row stacks as "12.5 hours" over "MAIN STORY", the way the clean layouts
  already do.

  These used to sit on one line with the label pushed to the far edge, which
  lined the column up on both sides but made the bar as wide as the longest
  value and label combined -- a lot of game art covered to say very little. Two
  short lines are narrower than one long one, and the bar is sized by its
  content, so stacking roughly halves it.

  nowrap matters more here than it looks: the whole point is a narrow bar, and
  without it the browser would take that as licence to break "12.5 hours" or
  "MAIN + EXTRAS" across lines to make the bar narrower still.
*/
.hltb-info-vertical ul li {
    display: block;
    /*
      Centred within the bar rather than aligned to the screen edge. The rows
      are a stacked value and label of quite different widths, so edge
      alignment left the shorter line of each pair looking detached from the
      longer one; centring reads as one block in a column. Both variants match,
      so there is no longer a left-hand override.
    */
    text-align: center;
    white-space: nowrap;
}

.hltb-info p {
    margin: 0;
}

.hltb-gametime {
    font-size: var(--hltb-font-size, 16px);
    font-family: var(--hltb-font-family, inherit);
    color: var(--hltb-text-color, inherit);
    font-weight: bold;
}

.hltb-info-clean .hltb-gametime {
    font-size: var(--hltb-font-size, 20px);
    font-weight: bold;
}

.hltb-label {
    text-transform: uppercase;
    font-size: var(--hltb-label-font-size, 10px);
    font-family: var(--hltb-font-family, inherit);
    color: var(--hltb-label-color, inherit);
}

.hltb-info-vertical .hltb-label {
    opacity: 0.75;
}

.hltb-details-btn {
    background: transparent !important;
    color: #1a9fff !important;
    margin: auto !important;
    font-size: 10px !important;
    font-weight: bold !important;
    text-transform: uppercase;
    line-height: 10px !important;
}
.hltb-details-btn-clean {
    margin: auto !important;
}

.hltb-info-vertical .hltb-details-btn {
    margin: 4px 0 0 0 !important;
    padding: 0 !important;
    /* Follows the stats above it, which are centred. */
    text-align: center;
}

.hltb-details-btn:focus {
    color: white !important;
}
.hltb-details-btn:hover {
    color: white !important;
}
`}
    </style>
);
