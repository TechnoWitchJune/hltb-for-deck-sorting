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
    | 'none';

export type LibraryView = {
    rowArt: RowArt;
};

export const DEFAULT_LIBRARY_VIEW: LibraryView = {
    // The icon costs almost no row height while making the list scannable,
    // which is the better default for a page meant for picking a game.
    rowArt: 'icon',
};

/** Pixel size of the art slot, so the row and the image agree on one source. */
export const ROW_ART_SIZE: Record<RowArt, { width: number; height: number }> = {
    // Square, matching Steam's own icon assets.
    icon: { width: 24, height: 24 },
    // 92x43 keeps the ~2.15:1 of Steam's header art without rounding artefacts.
    capsule: { width: 92, height: 43 },
    none: { width: 0, height: 0 },
};
