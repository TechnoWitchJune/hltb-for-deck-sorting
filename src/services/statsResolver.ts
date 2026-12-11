import {
    HLTBOverride,
    HLTBStats,
    STATS_SCHEMA,
    secondsToDisplay,
} from '../hooks/GameInfoData';
import {
    GameStatsData,
    lookupById,
    lookupGame,
    NoCorsFetch,
} from './hltbClient';
import { normalizeTitle } from './matcher';

/**
 * How long a cached row stays fresh.
 *
 * Two clocks, because the two callers want different things. A game you are
 * looking at is worth re-checking fairly often -- its HLTB page may have gained
 * submissions since. A row the backfill wrote is not: refreshing a 500-game
 * library on the twelve-hour clock would mean hundreds of requests twice a day
 * for times that move by minutes per year.
 */
export const INTERACTIVE_TTL_HOURS = 12;
export const BACKFILL_TTL_HOURS = 24 * 30;

/** True when a cached row should be re-fetched. */
export function isStale(stats: HLTBStats, now: Date = new Date()): boolean {
    const updated =
        stats.lastUpdatedAt instanceof Date
            ? stats.lastUpdatedAt
            : new Date(stats.lastUpdatedAt ?? 0);
    const elapsedHours =
        Math.abs(now.getTime() - updated.getTime()) / (60 * 60 * 1000);
    const ttl = stats.fromBackfill ? BACKFILL_TTL_HOURS : INTERACTIVE_TTL_HOURS;
    return elapsedHours > ttl;
}

/**
 * Whether a row with no times is worth asking about again.
 *
 * Only the user marking a game as absent is final, because that is a decision
 * rather than an observation. Everything else is governed by the staleness
 * clock above.
 *
 * 'no-results' used to be permanent too, on the reasoning that a game HLTB has
 * never heard of will not appear because a backfill ran twice. That is wrong on
 * both counts. HLTB gains entries continuously, so "no entry" is an observation
 * with a date on it and not a fact; and treating it as permanent meant a single
 * bad pass could put a whole library beyond the reach of the fetch button,
 * which is exactly what happened when a retired endpoint answered every lookup
 * with an HTML page. Letting the thirty-day backfill clock govern it costs one
 * retry per game per month and cannot wedge.
 */
export function shouldRetry(stats: HLTBStats | null | undefined): boolean {
    if (!stats) return true;
    if (stats.outcome === 'manual-none') return false;
    return true;
}

/** True when a row carries at least one real time, rather than all '--'. */
export function hasTimes(stats: HLTBStats | null | undefined): boolean {
    if (!stats) return false;
    return Boolean(
        (stats.mainSeconds ?? 0) ||
            (stats.mainPlusSeconds ?? 0) ||
            (stats.completeSeconds ?? 0) ||
            (stats.allStylesSeconds ?? 0)
    );
}

/**
 * Whether a freshly resolved row may be written over what is already cached.
 *
 * The rule is that a lookup is never allowed to destroy data by failing. A
 * backfill over a library of several hundred games is several hundred chances
 * for the network or the site to be unavailable, and without this a single
 * outage mid-pass silently replaced every matched row with zeros -- which is
 * indistinguishable, afterwards, from HLTB genuinely having no entry for any of
 * them. Losing times is much worse than keeping stale ones: they get refreshed
 * on the next pass either way, and the cache is the only copy.
 */
export function mayReplace(
    resolved: HLTBStats,
    previous: HLTBStats | null | undefined
): boolean {
    if (resolved.outcome === 'unreachable') return false;
    if (hasTimes(resolved)) return true;
    // A user's explicit "this game has no HLTB entry" is data, not an absence.
    if (resolved.outcome === 'manual-none') return true;
    return !hasTimes(previous);
}

/** Keys a correction can be stored under, most specific first. */
export function overrideKeys(appId: number, rawTitle: string): string[] {
    const byName = normalizeTitle(rawTitle);
    return byName ? [`${appId}`, `name:${byName}`] : [`${appId}`];
}

function findOverride(
    overrides: Record<string, HLTBOverride>,
    appId: number,
    rawTitle: string
): HLTBOverride | undefined {
    for (const key of overrideKeys(appId, rawTitle)) {
        const found = overrides[key];
        if (found) return found;
    }
    return undefined;
}

function statsFromSeconds(
    seconds: {
        main: number;
        mainPlus: number;
        complete: number;
        allStyles: number;
    },
    base: Partial<HLTBStats>
): HLTBStats {
    return {
        mainStat: secondsToDisplay(seconds.main),
        mainPlusStat: secondsToDisplay(seconds.mainPlus),
        completeStat: secondsToDisplay(seconds.complete),
        allStylesStat: secondsToDisplay(seconds.allStyles),
        mainSeconds: seconds.main,
        mainPlusSeconds: seconds.mainPlus,
        completeSeconds: seconds.complete,
        allStylesSeconds: seconds.allStyles,
        lastUpdatedAt: new Date(),
        showStats: base.showStats ?? true,
        gameId: base.gameId,
        matchedName: base.matchedName,
        matchConfidence: base.matchConfidence,
        matchSource: base.matchSource,
        outcome: base.outcome,
        fromBackfill: base.fromBackfill,
        schema: STATS_SCHEMA,
    };
}

function statsFromGame(
    game: GameStatsData,
    base: Partial<HLTBStats>
): HLTBStats {
    return statsFromSeconds(
        {
            main: Math.max(0, game.comp_main),
            mainPlus: Math.max(0, game.comp_plus),
            complete: Math.max(0, game.comp_100),
            allStyles: Math.max(0, game.comp_all),
        },
        { ...base, gameId: game.game_id, matchedName: game.game_name }
    );
}

export type ResolveArgs = {
    fetchNoCors: NoCorsFetch;
    appId: number;
    rawTitle: string;
    overrides: Record<string, HLTBOverride>;
    /** The cached row, so showStats and a previous match survive a refresh. */
    previous?: HLTBStats | null;
    /** Marks the written row as bulk-acquired, which gives it the long TTL. */
    fromBackfill?: boolean;
};

/**
 * Produce the stats row to store for one game.
 *
 * Order of authority: a manual correction, then HLTB. A correction is checked
 * first and never overwritten by a lookup, which is what makes it stick across
 * the periodic refresh.
 */
export async function resolveStats({
    fetchNoCors,
    appId,
    rawTitle,
    overrides,
    previous,
    fromBackfill,
}: ResolveArgs): Promise<HLTBStats> {
    const carried: Partial<HLTBStats> = {
        showStats: previous?.showStats ?? true,
        fromBackfill,
    };

    const override = findOverride(overrides, appId, rawTitle);

    if (override?.noEntry) {
        return statsFromSeconds(
            { main: 0, mainPlus: 0, complete: 0, allStyles: 0 },
            { ...carried, outcome: 'manual-none', matchSource: 'manual-times' }
        );
    }

    if (
        override &&
        (override.mainSeconds ||
            override.mainPlusSeconds ||
            override.completeSeconds ||
            override.allStylesSeconds)
    ) {
        return statsFromSeconds(
            {
                main: override.mainSeconds ?? 0,
                mainPlus: override.mainPlusSeconds ?? 0,
                complete: override.completeSeconds ?? 0,
                allStyles: override.allStylesSeconds ?? 0,
            },
            {
                ...carried,
                outcome: 'matched',
                matchSource: 'manual-times',
                matchConfidence: 1,
            }
        );
    }

    if (override?.gameId) {
        const game = await lookupById(fetchNoCors, override.gameId);
        if (game) {
            return statsFromGame(game, {
                ...carried,
                outcome: 'matched',
                matchSource: 'manual-link',
                matchConfidence: 1,
            });
        }
        if (game === undefined) {
            /*
              HLTB was unreachable rather than unaware of the id. Returning here
              instead of falling through protects the user's correction: a
              search could match some other game and quietly replace the one
              they explicitly linked.
            */
            return unreachable(carried, previous);
        }
        // The linked id did not resolve; fall through to a normal search rather
        // than returning nothing, so a mistyped id is not a dead end.
    }

    const result = await lookupGame(fetchNoCors, rawTitle, appId);
    if (result.outcome === 'matched' && result.game) {
        return statsFromGame(result.game, {
            ...carried,
            outcome: 'matched',
            matchSource: result.source,
            matchConfidence: result.confidence,
        });
    }

    if (result.outcome === 'unreachable') {
        return unreachable(carried, previous, result.detail);
    }

    return statsFromSeconds(
        { main: 0, mainPlus: 0, complete: 0, allStyles: 0 },
        { ...carried, outcome: result.outcome }
    );
}

/**
 * What to return when HLTB could not be reached.
 *
 * Any previously cached row is handed straight back, timestamp included. That
 * keeps the times on screen and, because the stale clock is not reset, leaves
 * the row due for another attempt rather than looking freshly confirmed.
 * Callers must not write an 'unreachable' row to the cache -- see mayReplace.
 */
function unreachable(
    carried: Partial<HLTBStats>,
    previous: HLTBStats | null | undefined,
    detail?: string
): HLTBStats {
    if (previous) return previous;
    return statsFromSeconds(
        { main: 0, mainPlus: 0, complete: 0, allStyles: 0 },
        { ...carried, outcome: 'unreachable', unreachableDetail: detail }
    );
}
