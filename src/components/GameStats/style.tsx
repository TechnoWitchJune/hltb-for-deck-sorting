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

.hltb-info-clean-default {
    background: var(--hltb-background, rgba(14, 20, 27, 0.5));
    position: absolute;
    border: none;
    padding-top: 0px;
    top: -40px;
    height: 40px;
    width: 100%;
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

.hltb-info-clean ul {
    display: block;
    flex-direction: column;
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
    gap: var(--hltb-row-gap, 2px);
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
