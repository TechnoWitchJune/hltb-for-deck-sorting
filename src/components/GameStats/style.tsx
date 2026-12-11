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
  Vertical layout: a full-height bar flush against the right screen edge, with
  the stats stacked and centred in it.

  Fixed rather than absolute, which is the one real decision here. This element
  is spliced into the middle of Steam's hero view, so the nearest positioned
  ancestor is the plugin's own wrapper sitting at whatever height the splice
  landed at -- there is no ancestor box that corresponds to the hero. The old
  layout worked around that with a top of -55vh, a guess that cannot span a
  full height because it does not know where it starts. Fixing to the viewport
  is what makes "flush to the edge, full height" mean the same thing on any
  client resolution, and display:none on the wrapper still hides it, because
  that removes the whole subtree regardless of positioning.

  top/bottom/right together set the height, so no explicit height is needed and
  the margin inset applies to all three edges it touches at once.
*/
.hltb-info-vertical {
    background: var(--hltb-background, rgba(14, 20, 27, 0.5));
    position: fixed;
    top: var(--hltb-margin, 0px);
    bottom: var(--hltb-margin, 0px);
    right: var(--hltb-margin, 0px);
    width: fit-content;
    border: none;
    box-sizing: border-box;
    padding: var(--hltb-padding, 14px);
    /* Centres the stats in the full height rather than stacking from the top. */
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
  The row gap is fixed rather than configurable. The panel's own spacing is the
  padding setting; a second spacing slider for the gap between four rows was
  more knobs than the result justified.
*/
.hltb-info-vertical ul {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    padding: 0;
    margin: 0;
    list-style: none;
}

.hltb-info ul li {
    text-align: center;
}

/*
  Each row reads as "12.5 hours   MAIN STORY": the number leads because that is
  what is being compared, and the label is pushed to the far edge so a column
  of rows lines up on both sides.
*/
.hltb-info-vertical ul li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 14px;
    text-align: right;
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
    text-align: right;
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
