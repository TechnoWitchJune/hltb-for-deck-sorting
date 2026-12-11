/**
 * Look of the stats block.
 *
 * Every value here was previously hardcoded in the stylesheet. They are applied
 * as CSS custom properties on the wrapper element rather than by regenerating
 * the stylesheet, so there is still exactly one injected <style> and changing a
 * size does not re-inject it.
 */
export type HLTBAppearance = {
    /** Size of the times themselves, in px. */
    fontSize: number;
    /** Size of the uppercase labels under them, in px. */
    labelFontSize: number;
    /** '' inherits the Steam UI font. */
    fontFamily: string;
    /** '#RRGGBB'. Combined with backgroundOpacity into an rgba() fill. */
    backgroundColor: string;
    /** 0-100. 0 removes the panel fill entirely. */
    backgroundOpacity: number;
    /** '' inherits the surrounding text colour. */
    textColor: string;
    /** '' inherits; otherwise the uppercase labels get their own colour. */
    labelColor: string;
    /**
     * Inset of the whole panel from the screen edges it touches, in px.
     *
     * Applies outside the background. 0 leaves the fill flush against the edge,
     * which is the intended look; raising it floats the panel inward and shows
     * the artwork behind on all three sides at once.
     */
    margin: number;
    /** Space between the panel's background edge and the stats inside it, in px. */
    padding: number;
    /** Space between stat rows, in px. */
    rowGap: number;
    /**
     * Nudge the stat block up or down within the bar, in px.
     *
     * Negative is up, positive is down, 0 leaves it centred. Applied as a
     * transform rather than by changing the centring, so it shifts what is
     * already a centred block instead of replacing one alignment rule with
     * another -- which keeps 0 meaning exactly "centred" no matter how tall the
     * bar or the block is.
     *
     * Exists because where the block *should* sit depends on the artwork behind
     * it, which varies per game and is not something this plugin can see.
     */
    textOffset: number;
    /**
     * Put each value and its label on one line instead of stacking them.
     *
     * Offered for the default bar across the top, where the four stats sit side
     * by side and the bar's height is what the stacking costs. The floating
     * layouts are a narrow column, where the same change would widen them over
     * the artwork -- which is the trade the vertical bars were deliberately
     * moved away from -- so the control is not shown for those.
     */
    inlineLabels: boolean;
    /**
     * Slide the play-bar strip left or right, in px. Negative is left.
     *
     * The strip is anchored to where this plugin is spliced into Steam's page,
     * which is the only reference point available -- nothing here can measure
     * where the play-time block ends or where the settings button begins, and
     * both move with the window size and the length of the play time. So the
     * gap between them is found by sliding, not calculated.
     */
    playbarOffsetX: number;
    /** Nudge the play-bar strip up or down independently, in px. */
    playbarOffsetY: number;
    /**
     * Put the label above its value instead of below it.
     *
     * Reads as "MAIN STORY / 12 hours" rather than "12 hours / MAIN STORY".
     * Which way round is better depends on whether the strip is being read as a
     * column of figures or as a caption, so it is a choice.
     */
    swapLabels: boolean;
    /**
     * Space between a value and its own label, in px.
     *
     * Distinct from rowGap, which separates one stat from the next. Both
     * existed as one hardcoded number before, so tightening the stats together
     * also squashed each value against its label.
     */
    labelGap: number;
    /** Show the HowLongToBeat wordmark above the stats. */
    showWordmark: boolean;
    wordmarkFontSize: number;
    /** '' inherits the surrounding text colour. */
    wordmarkColor: string;
    wordmarkOffsetX: number;
    wordmarkOffsetY: number;
    /** Show a clock icon to the left of the stats. */
    showClock: boolean;
    /** '' inherits the surrounding text colour. */
    clockColor: string;
    /** Icon size in px, which is what "scale" means for an SVG that has none. */
    clockSize: number;
    clockOffsetX: number;
    clockOffsetY: number;
    /**
     * Height of the vertical bar, as a percentage of screen height.
     *
     * The bar is anchored upwards from the point this plugin is spliced into
     * Steam's app page, which sits at the bottom of the game artwork -- so this
     * is how far up the art it reaches, and the Play/Options bar underneath is
     * never covered regardless of the value. Configurable rather than fixed
     * because the art occupies a different share of the screen on different
     * client resolutions, and getting it wrong is only visible on a device.
     */
    barHeightPercent: number;
};

/** Matches the values the stylesheet falls back to, so nothing moves. */
export const DEFAULT_APPEARANCE: HLTBAppearance = {
    fontSize: 16,
    labelFontSize: 10,
    fontFamily: '',
    backgroundColor: '#0E141B',
    backgroundOpacity: 50,
    textColor: '',
    labelColor: '',
    margin: 0,
    padding: 14,
    rowGap: 2,
    textOffset: 0,
    inlineLabels: false,
    playbarOffsetX: 0,
    playbarOffsetY: 0,
    swapLabels: false,
    labelGap: 0,
    showWordmark: false,
    wordmarkFontSize: 12,
    wordmarkColor: '',
    wordmarkOffsetX: 0,
    wordmarkOffsetY: 0,
    showClock: false,
    clockColor: '',
    clockSize: 18,
    clockOffsetX: 0,
    clockOffsetY: 0,
    /*
      55 matches the offset upstream's floating layouts use to sit on the art,
      which is the one measurement of Steam's app page this project has that was
      arrived at against a real client rather than guessed.
    */
    barHeightPercent: 55,
};

/** Fonts known to exist in the Steam client UI. */
export const FONT_CHOICES = [
    { value: '', label: 'Default' },
    { value: '"Motiva Sans", sans-serif', label: 'Motiva Sans' },
    { value: 'Arial, sans-serif', label: 'Arial' },
    { value: '"Trebuchet MS", sans-serif', label: 'Trebuchet MS' },
    { value: 'Georgia, serif', label: 'Georgia' },
    { value: '"Courier New", monospace', label: 'Courier New' },
] as const;

/** '#RRGGBB' + 0-100 -> 'rgba(r, g, b, a)'. Invalid hex falls back to the default. */
export function toRgba(hex: string, opacityPercent: number): string {
    const clean = String(hex ?? '')
        .trim()
        .replace(/^#/, '');
    const expanded =
        clean.length === 3
            ? clean
                  .split('')
                  .map((char) => char + char)
                  .join('')
            : clean;
    const valid = /^[0-9a-fA-F]{6}$/.test(expanded)
        ? expanded
        : DEFAULT_APPEARANCE.backgroundColor.replace('#', '');
    const red = Number.parseInt(valid.slice(0, 2), 16);
    const green = Number.parseInt(valid.slice(2, 4), 16);
    const blue = Number.parseInt(valid.slice(4, 6), 16);
    const alpha = Math.min(100, Math.max(0, opacityPercent)) / 100;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** '#rgb'/'rgb'/'#rrggbb'/'rrggbb' -> '#RRGGBB', or null when unusable. */
export function normalizeHex(raw: string): string | null {
    const text = String(raw ?? '')
        .trim()
        .replace(/^#/, '');
    const expanded =
        text.length === 3
            ? text
                  .split('')
                  .map((char) => char + char)
                  .join('')
            : text;
    return /^[0-9a-fA-F]{6}$/.test(expanded)
        ? `#${expanded.toUpperCase()}`
        : null;
}

/**
 * The custom properties the stylesheet reads. Returned as a plain object so it
 * can go straight into a style prop.
 */
export function appearanceVars(
    appearance: HLTBAppearance
): Record<string, string> {
    const vars: Record<string, string> = {
        '--hltb-font-size': `${appearance.fontSize}px`,
        '--hltb-label-font-size': `${appearance.labelFontSize}px`,
        '--hltb-background': toRgba(
            appearance.backgroundColor,
            appearance.backgroundOpacity
        ),
        '--hltb-margin': `${appearance.margin}px`,
        '--hltb-padding': `${appearance.padding}px`,
        '--hltb-row-gap': `${appearance.rowGap}px`,
        '--hltb-text-offset': `${appearance.textOffset}px`,
        '--hltb-playbar-x': `${appearance.playbarOffsetX}px`,
        '--hltb-playbar-y': `${appearance.playbarOffsetY}px`,
        '--hltb-label-gap': `${appearance.labelGap}px`,
        '--hltb-wordmark-size': `${appearance.wordmarkFontSize}px`,
        '--hltb-wordmark-color': appearance.wordmarkColor || 'inherit',
        '--hltb-wordmark-x': `${appearance.wordmarkOffsetX}px`,
        '--hltb-wordmark-y': `${appearance.wordmarkOffsetY}px`,
        '--hltb-clock-color': appearance.clockColor || 'inherit',
        '--hltb-clock-size': `${appearance.clockSize}px`,
        '--hltb-clock-x': `${appearance.clockOffsetX}px`,
        '--hltb-clock-y': `${appearance.clockOffsetY}px`,
        '--hltb-bar-height': `${appearance.barHeightPercent}vh`,
        // 'inherit' keeps the Steam UI's own value when nothing is chosen.
        '--hltb-font-family': appearance.fontFamily || 'inherit',
        '--hltb-text-color': appearance.textColor || 'inherit',
        '--hltb-label-color': appearance.labelColor || 'inherit',
    };
    return vars;
}
