import {
    MatchOutcome,
    MatchSource,
    pickBestMatch,
    queryVariants,
} from './matcher';

/**
 * The only capability this layer needs from the host: a fetch that is not
 * subject to the Steam client's CORS policy.
 *
 * Deliberately a narrow function type that the caller supplies, rather than an
 * import of `fetchNoCors` from `@decky/api`. That module connects to the loader
 * at import time and throws without a plugin manifest, so importing it here
 * would make this file -- and statsResolver and backfill above it -- impossible
 * to bundle for the node tests. Keeping the dependency as an argument is also
 * what lets the tests drive the matcher with canned responses.
 */
export type NoCorsFetch = (
    input: string,
    init?: RequestInit
) => Promise<Response>;

/** One row of HLTB's search response. */
export type GameStatsData = {
    count: number;
    game_id: number;
    game_name: string;
    game_name_date: number;
    game_alias: string;
    game_type: string;
    game_image: string;
    comp_lvl_combine: number;
    comp_lvl_sp: number;
    comp_lvl_co: number;
    comp_lvl_mp: number;
    comp_lvl_spd: number;
    comp_main: number;
    comp_plus: number;
    comp_100: number;
    comp_all: number;
    comp_main_count: number;
    comp_plus_count: number;
    comp_100_count: number;
    comp_all_count: number;
    invested_co: number;
    invested_mp: number;
    invested_co_count: number;
    invested_mp_count: number;
    count_comp: number;
    count_speedrun: number;
    count_backlog: number;
    count_review: number;
    review_score: number;
    count_playing: number;
    count_retired: number;
    profile_dev: string;
    profile_popular: number;
    profile_steam: number;
    profile_platform: string;
    release_world: number;
};

export type SearchResults = {
    category: string;
    color: string;
    count: number;
    data: GameStatsData[];
    pageCurrent: number;
    pageSize: number;
    pageTotal: number;
    title: string;
};

const SEARCH_URL = 'https://howlongtobeat.com/api/search';

/**
 * Minimum gap between requests to HowLongToBeat.
 *
 * Not a tuning knob. HLTB is a small, volunteer-run site with no bulk endpoint,
 * so filling a 500-game library means 500 separate searches. Pacing them is the
 * difference between being a guest and being a problem, and a backfill that
 * takes eight minutes in the background costs the user nothing.
 */
export const MIN_REQUEST_GAP_MS = 1000;

/**
 * Everything goes through one serial queue.
 *
 * There are two callers -- the stats block on a game's page and the library
 * backfill -- and before this they fetched independently. Opening a game while
 * a backfill ran produced two concurrent requests and defeated the pacing, so
 * the limiter has to live below both of them rather than inside either.
 */
let queueTail: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Run `task` after every previously queued task, respecting the pacing gap. */
export function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queueTail.then(async () => {
        const since = Date.now() - lastRequestAt;
        if (since < MIN_REQUEST_GAP_MS) {
            await delay(MIN_REQUEST_GAP_MS - since);
        }
        lastRequestAt = Date.now();
        return task();
    });
    // The tail must not reject, or one failure would wedge the whole queue.
    queueTail = run.catch(() => undefined);
    return run;
}

function searchBody(terms: string[]) {
    return {
        searchType: 'games',
        searchTerms: terms,
        searchPage: 1,
        size: 50,
        searchOptions: {
            games: {
                userId: 0,
                platform: '',
                sortCategory: 'name',
                rangeCategory: 'main',
                rangeTime: { min: 0, max: 0 },
                gameplay: { perspective: '', flow: '', genre: '' },
                modifier: 'hide_dlc',
            },
            users: {},
            filter: '',
            sort: 0,
            randomizer: 0,
        },
    };
}

/**
 * Result of one search request.
 *
 * 'unreachable' is not a flavour of "nothing found": see MatchOutcome. A reply
 * that is not the JSON the search API returns counts as unreachable, because
 * that is what a bot challenge, a captcha interstitial, a proxy error page and
 * a moved endpoint all look like -- all of them answer 200 with HTML.
 */
export type SearchResult =
    | { reached: true; candidates: GameStatsData[] }
    | { reached: false; detail: string };

/** One search request. Never throws. */
async function search(
    fetchNoCors: NoCorsFetch,
    terms: string[]
): Promise<SearchResult> {
    try {
        const res = await fetchNoCors(SEARCH_URL, {
            method: 'POST',
            /*
              These mirror what the site's own search XHR sends.

              Inherited from upstream with two faults fixed. The User-Agent was
              prefixed with a literal "Chrome: ", making it a malformed header
              value, and it claimed Chrome 60 -- a 2017 build. Between them that
              is a strong enough bot signal to be worth ruling out before
              concluding anything about why a request was refused. There was
              also an `Authority` header, which is not an HTTP/1.1 header at all
              (HTTP/2 spells it `:authority` and sets it from the URL), so it
              was only ever noise on the wire.
            */
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/plain, */*',
                'Accept-Language': 'en-US,en;q=0.9',
                Origin: 'https://howlongtobeat.com',
                Referer: 'https://howlongtobeat.com/',
                'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            /*
              The old decky ServerAPI took a `json` option and handed back a
              wrapper of { status, body }. @decky/api's fetchNoCors proxies the
              request through the loader and resolves to a real Response, so the
              body is encoded here and read back through res.json().
            */
            body: JSON.stringify(searchBody(terms)),
        });
        if (!res.ok) {
            return { reached: false, detail: `HTTP ${res.status}` };
        }
        /*
          Read as text and parsed here rather than through res.json(), so that a
          non-JSON reply is a distinguishable outcome instead of an exception
          that looks identical to a network failure. The body is also what
          identifies a challenge page, which is the difference between telling
          the user "HLTB has no entry for this" and "HLTB is refusing requests".
        */
        const body = await res.text();
        let parsed: SearchResults;
        try {
            parsed = JSON.parse(body) as SearchResults;
        } catch {
            return { reached: false, detail: describeNonJson(body) };
        }
        if (!Array.isArray(parsed?.data)) {
            return { reached: false, detail: 'reply had no data array' };
        }
        return { reached: true, candidates: parsed.data };
    } catch (error) {
        return {
            reached: false,
            detail: error instanceof Error ? error.message : 'request failed',
        };
    }
}

/**
 * Turn a non-JSON reply into something worth putting in front of a user.
 *
 * HLTB sits behind bot protection that answers every request, including API
 * requests, with 200 and an HTML challenge page. Recognising that case is the
 * difference between a report the user can act on and "0 of 400 games matched".
 */
function describeNonJson(body: string): string {
    const head = body.slice(0, 2000).toLowerCase();
    if (head.includes('client challenge') || head.includes('_fs-ch-')) {
        return 'blocked by a bot challenge';
    }
    if (head.includes('captcha') || head.includes('just a moment')) {
        return 'blocked by a captcha';
    }
    if (head.includes('<!doctype html') || head.includes('<html')) {
        return 'got a web page instead of search results';
    }
    return 'reply was not valid JSON';
}

export type LookupResult = {
    outcome: MatchOutcome;
    /** Present only when outcome is 'matched'. */
    game?: GameStatsData;
    confidence?: number;
    source?: MatchSource;
    /** Candidates from the last query that returned any, for the fix-match UI. */
    candidates: GameStatsData[];
    /** Why HLTB could not be reached. Present only when outcome is 'unreachable'. */
    detail?: string;
};

/**
 * Resolve a library title to a HLTB record.
 *
 * Tries each query variant in turn and stops at the first that returns
 * candidates, which is what rescues titles whose edition suffix or launcher tag
 * previously sank the search. Distinguishes "HLTB knows nothing by any name"
 * from "candidates existed but none were close enough", because only the second
 * is worth re-trying when the matcher improves or the user corrects it -- and
 * both from "HLTB could not be reached", which must not be cached at all.
 */
export async function lookupGame(
    fetchNoCors: NoCorsFetch,
    rawTitle: string,
    appId: number
): Promise<LookupResult> {
    const variants = queryVariants(rawTitle);
    if (!variants.length) return { outcome: 'no-results', candidates: [] };

    for (const variant of variants) {
        const terms = variant.split(' ').filter(Boolean);
        if (!terms.length) continue;
        const result = await enqueue(() => search(fetchNoCors, terms));
        /*
          Abandoned on the first failure rather than trying the remaining
          variants. Whatever stopped one request -- no network, a blocked
          endpoint -- will stop the next, and retrying would turn one outage
          into several requests per game across the whole library.
        */
        if (!result.reached) {
            return {
                outcome: 'unreachable',
                candidates: [],
                detail: result.detail,
            };
        }
        const candidates = result.candidates;
        if (!candidates.length) continue;

        const match = pickBestMatch(rawTitle, appId, candidates);
        if (match) {
            return {
                outcome: 'matched',
                game: match.candidate,
                confidence: match.confidence,
                source: match.source,
                candidates,
            };
        }
        // Candidates existed but none were close enough. Keep looking with the
        // remaining, broader variants before giving up.
        if (variant === variants[variants.length - 1]) {
            return { outcome: 'below-threshold', candidates };
        }
    }
    return { outcome: 'no-results', candidates: [] };
}

/**
 * Fetch one specific HLTB game by id, for a manual correction.
 *
 * Returns undefined when HLTB could not be reached, as distinct from null for
 * "no game has that id". The caller has to tell those apart: a correction the
 * user typed must not be discarded because the site happened to be down.
 */
export async function lookupById(
    fetchNoCors: NoCorsFetch,
    gameId: number
): Promise<GameStatsData | null | undefined> {
    // HLTB has no id endpoint on the search API, so the id is searched for and
    // matched exactly. Searching the bare number reliably surfaces it.
    const result = await enqueue(() => search(fetchNoCors, [String(gameId)]));
    if (!result.reached) return undefined;
    return result.candidates.find((c) => c.game_id === gameId) ?? null;
}
