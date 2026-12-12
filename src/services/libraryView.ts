/**
 * How the sort/filter list draws itself.
 *
 * Kept apart from LibraryFilters in ./librarySort on purpose. Filters decide
 * which games the list contains and are reset together by the "Reset filters"
 * button; this decides how a row looks, and resetting a filter should not
 * change that. Separate storage is what makes that distinction real rather
 * than a convention.
 */

/**
 * Artwork shown at the start of each row.
 *
 * The trade is art against how many games fit on screen, and there is no right
 * answer for both a quick glance and a 200-game backlog -- hence a choice
 * rather than a default nobody can change.
 */
export type RowArt =
    /** Square icon. Rows stay their text height, so most games stay visible. */
    | 'icon'
    /** Wide header-shaped image. Taller rows, far more recognisable. */
    | 'capsule'
    /** No artwork at all, for the densest possible list. */
    | 'none'
    /*
      Not artwork: a readout of what the art lookup actually found for each
      game. Here because artwork for non-Steam games failed twice in a row and
      each attempt to fix it blind cost a round trip to a device. This reports
      the truth instead -- what Steam says about the game and which URLs came
      back -- so a fix can be aimed rather than guessed.
    */
    | 'debug';

export type LibraryView = {
    rowArt: RowArt;
    /**
     * Space left at the top of the page for Steam's header, in px.
     *
     * A setting rather than a measurement. This was first derived from the
     * header height Steam publishes on its tabbed-page class module, which did
     * not clear the header on a real device -- so the number is now simply
     * stated, and adjustable, because the overlay's real height is not
     * something a plugin can see and getting it wrong hides the first control
     * on the page.
     */
    topPadding: number;
};

export const DEFAULT_LIBRARY_VIEW: LibraryView = {
    // The icon costs almost no row height while making the list scannable,
    // which is the better default for a page meant for picking a game.
    rowArt: 'icon',
    // Generous on purpose: too much leaves a gap, too little hides a control.
    topPadding: 110,
};

/** Pixel size of the art slot, so the row and the image agree on one source. */
export const ROW_ART_SIZE: Record<RowArt, { width: number; height: number }> = {
    // Square, matching Steam's own icon assets.
    icon: { width: 24, height: 24 },
    // 92x43 keeps the ~2.15:1 of Steam's header art without rounding artefacts.
    capsule: { width: 92, height: 43 },
    none: { width: 0, height: 0 },
    // Wide enough to read a truncated URL, which is the whole point of it.
    debug: { width: 280, height: 40 },
};

/**
 * Geometry shared by a list row and the column header above it.
 *
 * In one place because the two were each carrying their own copy of these
 * numbers, and the header had no counterpart for the artwork slot at all -- so
 * the labels and totals sat a slot's width to the left of the figures they
 * were describing. Columns that must line up cannot be described twice.
 */
export const ROW_LAYOUT = {
    /** Gap between the artwork, the title and each figure. */
    gap: '0.75em',
    /** Horizontal inset, matching the row's own padding. */
    paddingX: '0.6em',
    /** Width of one numeric column. Wide enough for "100.5". */
    statWidth: '4.5em',
} as const;
