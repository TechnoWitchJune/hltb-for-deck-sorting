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
    /** Absent from /api/search/site replies. */
    comp_lvl_spd?: number;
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
    /** Absent from /api/search/site replies. */
    profile_dev?: string;
    profile_popular: number;
    /**
     * HLTB's own record of the game's Steam appid.
     *
     * Optional because /api/search/site does not return it, where the retired
     * /api/search did. That silently retires the matcher's strongest signal --
     * an exact appid agreement, which needed no fuzzy title comparison at all --
     * and leaves every match resting on title similarity. The field is kept
     * rather than deleted because the lookup degrades to a miss on its own and
     * costs nothing, and because HLTB may well restore it.
     */
    profile_steam?: number;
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

const SITE_URL = 'https://howlongtobeat.com';

/*
  The search API, as the site's own frontend calls it.

  `/api/search` -- what this plugin used, and what upstream still uses -- is
  gone. It answers 200 with an HTML page, so a client that trusts the status
  code and parses the body as JSON concludes "no results" for every game.

  The current path and the handshake in front of it were read out of the site's
  own Next.js chunks, where the search component does:

      const r = await fetch(`/api/search/site/init?t=${Date.now()}`)
      const { token } = await r.json()
      ...
      await fetch("/api/search/site", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-auth-token": token },
          body: JSON.stringify(payload),
      })

  HLTB has a history of moving this path to discourage scrapers, so treat a
  sudden run of 'unreachable' results as a sign it has moved again rather than
  as a connectivity problem. Deriving it at runtime by downloading and grepping
  the chunks, as some clients do, was considered and rejected: it is eleven
  extra requests per session to guess at minified code, and it fails in a way
  that is much harder to diagnose than a constant that needs updating.
*/
const SEARCH_URL = `${SITE_URL}/api/search/site`;
const SEARCH_INIT_URL = `${SITE_URL}/api/search/site/init`;

/**
 * How this client identifies itself, and it has to be honest.
 *
 * Claiming to be Chrome gets the request served a bot-challenge page instead of
 * JSON -- verified against the live site, where a spoofed browser agent was
 * challenged and this one was not. The token from /init also embeds the agent
 * that asked for it, so the same string has to be sent to both endpoints or the
 * search is rejected.
 */
const USER_AGENT =
    'hltb-for-deck-sorting/1.4.1 (+https://github.com/hulkrelax/hltb-for-deck)';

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

/*
  The request body, matching the shape the site's own search sends.

  Worth keeping aligned field for field. The endpoint validates more than it
  used to, and the fields that are easy to assume are decoration are not: `year`
  (not `rangeYear`), the `users` and `lists` sort categories, and `useCache` at
  the top level are all part of what the site posts.

  `size` is 20 because that is the maximum the server honours -- asking for 50
  returns a pageSize of 20 regardless. Candidate quality therefore depends on
  `sortCategory: 'popular'` putting the intended game on the first page, which
  it reliably does; the matcher scores titles itself and does not care about the
  order it receives them in.
*/
function searchBody(terms: string[]) {
    return {
        searchType: 'games',
        searchTerms: terms,
        searchPage: 1,
        size: 20,
        searchOptions: {
            games: {
                userId: 0,
                platform: '',
                sortCategory: 'popular',
                rangeCategory: 'main',
                rangeTime: { min: 0, max: 0 },
                gameplay: { perspective: '', flow: '', genre: '' },
                year: '',
                modifier: 'hide_dlc',
            },
            users: { sortCategory: 'postcount' },
            lists: { sortCategory: 'follows' },
            filter: '',
            sort: 0,
            randomizer: 0,
        },
        useCache: true,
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

/**
 * The search token, held for the session.
 *
 * Fetched once and reused across searches, which is what the site itself does
 * -- it inits on mount and keeps the token for every subsequent query. Doing it
 * per search would double the request count against a rate-limited API for no
 * benefit. The token embeds the caller's address and user agent and does
 * expire; a 403 is the signal, and the only correct response is to re-init and
 * retry once.
 */
let searchToken: string | null = null;

/** Discard the cached token so the next search fetches a fresh one. */
export function resetSearchToken() {
    searchToken = null;
}

type TokenResult = { ok: true; token: string } | { ok: false; detail: string };

async function fetchSearchToken(
    fetchNoCors: NoCorsFetch
): Promise<TokenResult> {
    try {
        // The cache-buster is what the site sends; without it an intermediate
        // proxy can hand back a token that has already expired.
        const res = await fetchNoCors(`${SEARCH_INIT_URL}?t=${Date.now()}`, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                'User-Agent': USER_AGENT,
                Referer: `${SITE_URL}/`,
            },
        });
        if (!res.ok) return { ok: false, detail: `init HTTP ${res.status}` };
        const body = await res.text();
        let parsed: { token?: unknown };
        try {
            parsed = JSON.parse(body) as { token?: unknown };
        } catch {
            return { ok: false, detail: describeNonJson(body) };
        }
        if (typeof parsed.token !== 'string' || !parsed.token) {
            return { ok: false, detail: 'search init returned no token' };
        }
        return { ok: true, token: parsed.token };
    } catch (error) {
        return {
            ok: false,
            detail:
                error instanceof Error ? error.message : 'search init failed',
        };
    }
}

/**
 * One search request, including the token handshake in front of it.
 *
 * Never throws. `retrying` guards the one re-attempt allowed after a 403, so an
 * endlessly rejected token cannot recurse.
 */
async function search(
    fetchNoCors: NoCorsFetch,
    terms: string[],
    retrying = false
): Promise<SearchResult> {
    if (!searchToken) {
        const token = await fetchSearchToken(fetchNoCors);
        if (!token.ok) return { reached: false, detail: token.detail };
        searchToken = token.token;
    }

    try {
        const res = await fetchNoCors(SEARCH_URL, {
            method: 'POST',
            /*
              These mirror what the site's own search XHR sends. The agent must
              match the one /init was called with, because the token it issued
              embeds it -- see USER_AGENT.

              The old decky ServerAPI took a `json` option and handed back a
              wrapper of { status, body }. @decky/api's fetchNoCors proxies the
              request through the loader and resolves to a real Response, so the
              body is encoded here and read back as text below.
            */
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/plain, */*',
                'User-Agent': USER_AGENT,
                Origin: SITE_URL,
                Referer: `${SITE_URL}/`,
                'x-auth-token': searchToken,
            },
            body: JSON.stringify(searchBody(terms)),
        });

        /*
          403 means the token expired rather than that anything is wrong with
          the request, which is how the site treats it too: it re-inits and
          retries exactly once before giving up.
        */
        if (res.status === 403 && !retrying) {
            searchToken = null;
            return search(fetchNoCors, terms, true);
        }
        if (res.status === 429) {
            return {
                reached: false,
                detail: 'rate limited by HowLongToBeat; try again in a minute',
            };
        }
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
