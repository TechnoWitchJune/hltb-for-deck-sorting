import type { HLTBStats } from '../hooks/GameInfoData';
import type { LibraryApp } from './library';

/**
 * Ordering and filtering a library by HLTB time.
 *
 * Pure, so the awkward decisions are testable: what to do with games that have
 * no time, and how to keep the order stable when many games share one.
 */

export type SortKey = 'main' | 'mainPlus' | 'complete' | 'allStyles' | 'name';

export type SortDirection = 'asc' | 'desc';

export type DataFilter = 'all' | 'with-data' | 'without-data';

export type InstallFilter = 'all' | 'installed';

export type SourceFilter = 'all' | 'steam' | 'shortcut';

export type LibraryFilters = {
    sortKey: SortKey;
    direction: SortDirection;
    data: DataFilter;
    install: InstallFilter;
    source: SourceFilter;
    /** Inclusive bounds in hours. 0 and Infinity mean unbounded. */
    minHours: number;
    maxHours: number;
    /** Case-insensitive substring of the title. */
    search: string;
    /**
     * Id of the Steam collection to restrict to, or '' for the whole library.
     *
     * Held as an id rather than as the member list, so that this stays a small
     * plain value and the membership is resolved by the caller at the point it
     * reads the store. See collectionMembers in ./library.
     */
    collection: string;
};

export const DEFAULT_FILTERS: LibraryFilters = {
    sortKey: 'main',
    direction: 'asc',
    data: 'all',
    install: 'all',
    source: 'all',
    minHours: 0,
    maxHours: Number.POSITIVE_INFINITY,
    search: '',
    collection: '',
};

export type LibraryRow = {
    app: LibraryApp;
    stats: HLTBStats | null;
};

const SECONDS_FIELD: Record<
    Exclude<SortKey, 'name'>,
    keyof Pick<
        HLTBStats,
        | 'mainSeconds'
        | 'mainPlusSeconds'
        | 'completeSeconds'
        | 'allStylesSeconds'
    >
> = {
    main: 'mainSeconds',
    mainPlus: 'mainPlusSeconds',
    complete: 'completeSeconds',
    allStyles: 'allStylesSeconds',
};

/** Seconds for a row under the chosen key, or 0 when unknown. */
export function secondsFor(row: LibraryRow, key: SortKey): number {
    if (key === 'name') return 0;
    const value = row.stats?.[SECONDS_FIELD[key]];
    return typeof value === 'number' && value > 0 ? value : 0;
}

export function hasTime(row: LibraryRow, key: SortKey): boolean {
    if (key === 'name') return true;
    return secondsFor(row, key) > 0;
}

/** Any usable time at all, for the with/without-data filter. */
export function hasAnyTime(row: LibraryRow): boolean {
    return (
        secondsFor(row, 'main') > 0 ||
        secondsFor(row, 'mainPlus') > 0 ||
        secondsFor(row, 'complete') > 0 ||
        secondsFor(row, 'allStyles') > 0
    );
}

/**
 * @param members appids of the chosen collection, or null for no restriction.
 */
export function applyFilters(
    rows: readonly LibraryRow[],
    filters: LibraryFilters,
    members: ReadonlySet<number> | null = null
): LibraryRow[] {
    const needle = filters.search.trim().toLowerCase();
    const minSeconds = Math.max(0, filters.minHours) * 3600;
    const maxSeconds = Number.isFinite(filters.maxHours)
        ? filters.maxHours * 3600
        : Number.POSITIVE_INFINITY;
    const bounded = minSeconds > 0 || Number.isFinite(maxSeconds);

    return rows.filter((row) => {
        if (members && !members.has(row.app.appId)) return false;
        if (needle && !row.app.title.toLowerCase().includes(needle)) {
            return false;
        }
        if (filters.install === 'installed' && !row.app.installed) return false;
        if (filters.source === 'steam' && row.app.isShortcut) return false;
        if (filters.source === 'shortcut' && !row.app.isShortcut) return false;

        const any = hasAnyTime(row);
        if (filters.data === 'with-data' && !any) return false;
        if (filters.data === 'without-data' && any) return false;

        /*
          A time range can only speak about games that have a time. Treating an
          unknown as 0 would sweep every unmatched game into "under 5 hours",
          which is the most misleading thing this screen could do, so they are
          excluded from a bounded range instead.
        */
        if (bounded && filters.sortKey !== 'name') {
            const seconds = secondsFor(row, filters.sortKey);
            if (seconds <= 0) return false;
            if (seconds < minSeconds) return false;
            if (seconds > maxSeconds) return false;
        }

        return true;
    });
}

/**
 * Sort rows, keeping games with no time at the end in both directions.
 *
 * Unknown is not "zero hours": sorting ascending would otherwise open with
 * every game the matcher failed on, burying the short games the user asked to
 * see. Title is the tiebreak so equal times do not shuffle between renders.
 */
export function sortRows(
    rows: readonly LibraryRow[],
    filters: LibraryFilters
): LibraryRow[] {
    const factor = filters.direction === 'asc' ? 1 : -1;
    const byTitle = (a: LibraryRow, b: LibraryRow) =>
        a.app.title.localeCompare(b.app.title, undefined, {
            sensitivity: 'base',
        });

    return [...rows].sort((a, b) => {
        if (filters.sortKey === 'name') {
            return byTitle(a, b) * factor;
        }

        const aHas = hasTime(a, filters.sortKey);
        const bHas = hasTime(b, filters.sortKey);
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (!aHas) return byTitle(a, b);

        const difference =
            secondsFor(a, filters.sortKey) - secondsFor(b, filters.sortKey);
        return difference !== 0 ? difference * factor : byTitle(a, b);
    });
}

export function buildRows(
    apps: readonly LibraryApp[],
    stats: Record<string, HLTBStats>
): LibraryRow[] {
    return apps.map((app) => ({
        app,
        stats: stats[`${app.appId}`] ?? null,
    }));
}

/** Filter then sort, which is the only order that makes the range meaningful. */
export function prepareRows(
    apps: readonly LibraryApp[],
    stats: Record<string, HLTBStats>,
    filters: LibraryFilters,
    members: ReadonlySet<number> | null = null
): LibraryRow[] {
    return sortRows(
        applyFilters(buildRows(apps, stats), filters, members),
        filters
    );
}

/** One summed stat, with the number of games that actually contributed. */
export type StatTotal = {
    seconds: number;
    games: number;
};

export type LibraryTotals = {
    main: StatTotal;
    mainPlus: StatTotal;
    complete: StatTotal;
    allStyles: StatTotal;
    /** Rows in the filtered list, contributing or not. */
    rows: number;
    /** Rows with no usable time at all, so absent from every sum. */
    withoutData: number;
};

/**
 * Sum each stat across the filtered rows.
 *
 * Each total carries its own game count, because the four have different
 * denominators: HLTB has a main-story time for far more games than it has a
 * completionist one. A single "across N games" figure next to four sums would
 * overstate the smaller ones, which for a backlog estimate is the error that
 * actually matters -- it is the difference between a plan and a wish.
 */
export function totalsFor(rows: readonly LibraryRow[]): LibraryTotals {
    const totals: LibraryTotals = {
        main: { seconds: 0, games: 0 },
        mainPlus: { seconds: 0, games: 0 },
        complete: { seconds: 0, games: 0 },
        allStyles: { seconds: 0, games: 0 },
        rows: rows.length,
        withoutData: 0,
    };

    const keys = ['main', 'mainPlus', 'complete', 'allStyles'] as const;
    for (const row of rows) {
        if (!hasAnyTime(row)) totals.withoutData += 1;
        for (const key of keys) {
            const seconds = secondsFor(row, key);
            if (seconds > 0) {
                totals[key].seconds += seconds;
                totals[key].games += 1;
            }
        }
    }
    return totals;
}

/**
 * The total matching the stat the list is ordered by.
 *
 * That is the number worth promoting next to the heading: the user has just
 * asked to sort by it, so it is the one they are reading the list against.
 * Sorting by name has no total of its own, and main story is the most widely
 * populated stat on HLTB, so it stands in.
 */
export function totalForSortKey(
    totals: LibraryTotals,
    key: SortKey
): StatTotal {
    return key === 'name' ? totals.main : totals[key];
}

/**
 * Seconds as a readable span of hours, for a total rather than one game.
 *
 * Totals run to thousands of hours, where a decimal place is noise, so it is
 * dropped above 100 hours. Days are appended once the number of hours stops
 * being something anyone can picture.
 */
export function formatTotalHours(seconds: number): string {
    const hours = seconds / 3600;
    if (hours <= 0) return '0 h';
    const text =
        hours < 100 ? `${hours.toFixed(1)} h` : `${Math.round(hours)} h`;
    if (hours < 48) return text;
    // Days of continuous play, which is how long a backlog actually reads.
    return `${text} (${(hours / 24).toFixed(1)} d)`;
}
