/**
 * Steam's own artwork for a game.
 *
 * `appStore` is a SteamUI global. @decky/ui types it, which is more than can be
 * said for `collectionStore` next door, but it is still an undocumented API
 * whose shape a client update can change -- so the contract here matches
 * ./library: every access is defensive and the only acceptable failure is a row
 * with no art, never a throw that takes the page down.
 *
 * The URLs come from appStore's own getters rather than from a hand-built CDN
 * path. That matters: nothing in the typings, and nothing published, fixes the
 * URL scheme for an appid, and a guessed path would break silently the moment
 * Steam moved its asset cache. These getters are what the client's own library
 * uses.
 */

/**
 * What this plugin needs from Steam's art for one game.
 *
 * Ordered candidates rather than one chosen URL. Picking the first non-empty
 * answer was not enough: some getters return a URL that exists but does not
 * load -- a placeholder, or art for an appid the client has not cached -- and
 * taking it blocked the good candidate behind it. That showed up as non-Steam
 * games with custom artwork displaying nothing at all, because their official
 * art getters answered first and answered uselessly. The row walks the list
 * and keeps going when an image fails.
 */
export type AppArt = {
    /** Square icons, best first. */
    iconUrls: string[];
    /** Wide images for the capsule row mode, best first. */
    capsuleUrls: string[];
    /** Whether Steam reports this as a non-Steam shortcut. For diagnostics. */
    shortcut: boolean;
};

const NO_ART: AppArt = { iconUrls: [], capsuleUrls: [], shortcut: false };

/*
  The getters take the overview object rather than an appid, and
  GetAppOverviewByAppID returns the narrower SteamAppOverview, so the overview
  has to be widened on the way through. AppStoreAppOverview is not exported from
  @decky/ui, which is why this is `unknown` rather than that type.
*/
type ArtStore = {
    GetAppOverviewByAppID?: (appId: number) => unknown;
    GetIconURLForApp?: (app: unknown) => unknown;
    /*
      Every wide-image getter Steam exposes, in the order they are tried.

      The first attempt at this used the two cached/uncached landscape getters
      alone and produced no capsule art at all on a real client, so the net is
      cast much wider now: user-supplied art, then the landscape pair, then the
      hero image, then the vertical capsules as a last resort. Several of these
      return an array rather than a string -- see allUrls.
    */
    GetCustomLandcapeImageURLs?: (app: unknown) => unknown;
    GetCachedLandscapeImageURLForApp?: (app: unknown) => unknown;
    GetLandscapeImageURLForApp?: (app: unknown) => unknown;
    GetCustomHeroImageURLs?: (app: unknown) => unknown;
    GetCustomVerticalCapsuleURLs?: (app: unknown) => unknown;
    GetCachedVerticalImageURLForApp?: (app: unknown) => unknown;
    GetVerticalCapsuleURLForApp?: (app: unknown) => unknown;
    GetPregeneratedVerticalCapsuleForApp?: (app: unknown) => unknown;
};

/**
 * Complete asset URLs Steam has already resolved for a game.
 *
 * A second source, because appStore's getters came back empty for capsule art
 * on a real client. These are plain strings rather than anything that needs
 * building, but they are only populated once Steam has loaded details for the
 * app -- which is not guaranteed for an arbitrary appid -- so this supplements
 * the getters rather than replacing them.
 */
type DetailsStore = {
    GetAppDetails?: (appId: number) => {
        libraryAssets?: {
            strCapsuleImage?: unknown;
            strHeroImage?: unknown;
        } | null;
    } | null;
};

declare global {
    // eslint-disable-next-line no-var
    var appStore: ArtStore | undefined;
    // eslint-disable-next-line no-var
    var appDetailsStore: DetailsStore | undefined;
}

/** A getter's result is only useful if it is a non-empty string. */
function asUrl(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value : null;
}

/**
 * Collect every URL these getters offer, in the order asked for.
 *
 * Steam returns '' rather than null for art it does not have, and a missing
 * method is entirely possible on a client build that moved things, so both are
 * skipped rather than treated as answers. Duplicates are dropped because
 * several getters legitimately return the same cached file.
 */
function allUrls(
    store: ArtStore,
    overview: unknown,
    getters: (keyof ArtStore)[]
): string[] {
    const out: string[] = [];
    const push = (value: unknown) => {
        const url = asUrl(value);
        if (url && !out.includes(url)) out.push(url);
    };
    for (const name of getters) {
        const getter = store[name];
        if (typeof getter !== 'function') continue;
        try {
            const result = (getter as (app: unknown) => unknown)(overview);
            /*
              The GetCustom*URLs getters return an array of the user's own
              artwork, newest first, where the rest return a single string.
              Treating only strings as answers is what made every custom-art
              game fall through to nothing.
            */
            if (Array.isArray(result)) result.forEach(push);
            else push(result);
        } catch {
            // This getter is unusable on this client; try the next.
        }
    }
    return out;
}

/** Wide art from Steam's resolved app details, if details are loaded. */
function detailsCapsules(appId: number): string[] {
    try {
        const assets =
            globalThis.appDetailsStore?.GetAppDetails?.(appId)?.libraryAssets;
        if (!assets) return [];
        return [
            asUrl(assets.strCapsuleImage),
            asUrl(assets.strHeroImage),
        ].filter((url): url is string => !!url);
    } catch {
        return [];
    }
}

/**
 * A non-Steam shortcut's icon, as a data URL built from the overview.
 *
 * Shortcuts have no icon on Steam's CDN, so the icon a user picked arrives as
 * base64 on the overview instead of as a URL -- which is why GetIconURLForApp
 * comes back empty for them and they showed no icon at all. The client only
 * populates those fields on request, so one is fired off when they are absent:
 * it resolves nothing now, but it means the icon is there the next time this
 * row is drawn.
 */
function shortcutIconUrl(appId: number, overview: unknown): string | null {
    const raw = overview as {
        icon_data?: unknown;
        icon_data_format?: unknown;
    } | null;
    const data = typeof raw?.icon_data === 'string' ? raw.icon_data : '';
    if (!data) {
        try {
            globalThis.SteamClient?.Apps?.RequestIconDataForApp?.(appId);
        } catch {
            // Not available on this client; the icon simply stays absent.
        }
        return null;
    }
    const format =
        typeof raw?.icon_data_format === 'string' && raw.icon_data_format
            ? raw.icon_data_format
            : 'png';
    return `data:image/${format};base64,${data}`;
}

/** True for a non-Steam shortcut, as the overview reports itself. */
function isShortcut(overview: unknown): boolean {
    const raw = overview as {
        BIsShortcut?: () => boolean;
        BIsModOrShortcut?: () => boolean;
    } | null;
    try {
        // Either predicate may be absent depending on the client build, the
        // same way services/library has to allow for.
        return Boolean(raw?.BIsShortcut?.() ?? raw?.BIsModOrShortcut?.());
    } catch {
        return false;
    }
}

/** Keep order, drop repeats. Several getters name the same cached file. */
function dedupe(urls: string[]): string[] {
    return urls.filter((url, index) => urls.indexOf(url) === index);
}

/*
  Resolved once per appid and kept.

  Two reasons. The art for a game does not change while the page is open, and
  these getters are undocumented work of unknown cost -- the list re-renders on
  every keystroke in the search box and on every slider drag, so repeating a few
  hundred lookups each time is a risk worth not taking. Cleared by
  resetAppArtCache when the library is refreshed, in case the user has just
  changed a game's artwork.
*/
const cache = new Map<number, AppArt>();

/** Steam's art for one game. Never throws; returns nulls when unavailable. */
export function getAppArt(appId: number): AppArt {
    if (!Number.isFinite(appId) || appId <= 0) return NO_ART;

    const cached = cache.get(appId);
    if (cached) return cached;

    const art = resolveAppArt(appId);
    cache.set(appId, art);
    return art;
}

function resolveAppArt(appId: number): AppArt {
    const store = globalThis.appStore;
    if (!store || typeof store.GetAppOverviewByAppID !== 'function') {
        return NO_ART;
    }

    let overview: unknown;
    try {
        overview = store.GetAppOverviewByAppID(appId);
    } catch {
        return NO_ART;
    }
    if (!overview) return NO_ART;

    /*
      Shortcuts are asked in a different order, and it matters.

      A non-Steam game has no official art, so everything it does have is
      either art the user set or art Steam generated for it -- and the
      resolved paths in appDetailsStore are where the client's own library
      reads a shortcut's custom capsule from. Asking the official getters
      first put their answers, which for a shortcut are placeholders or
      nothing, ahead of the real thing. Steam games keep the original order,
      where the official art is the right answer and details are the fallback.
    */
    const shortcut = isShortcut(overview);

    const customArt = allUrls(store, overview, [
        'GetCustomLandcapeImageURLs',
        'GetCustomHeroImageURLs',
        'GetCustomVerticalCapsuleURLs',
    ]);
    const officialWide = allUrls(store, overview, [
        'GetCachedLandscapeImageURLForApp',
        'GetLandscapeImageURLForApp',
    ]);
    const details = detailsCapsules(appId);
    // Portrait art is cropped hard in a wide slot, so it goes last either way.
    const portrait = allUrls(store, overview, [
        'GetCachedVerticalImageURLForApp',
        'GetVerticalCapsuleURLForApp',
        'GetPregeneratedVerticalCapsuleForApp',
    ]);

    return {
        iconUrls: [
            ...allUrls(store, overview, ['GetIconURLForApp']),
            // Last, so a real icon URL wins, but present so shortcuts have one.
            ...[shortcutIconUrl(appId, overview)].filter(
                (url): url is string => !!url
            ),
        ],
        shortcut,
        capsuleUrls: dedupe(
            shortcut
                ? [...customArt, ...details, ...officialWide, ...portrait]
                : [...customArt, ...officialWide, ...details, ...portrait]
        ),
    };
}

/** Forget every resolved URL, so changed artwork is picked up on a refresh. */
export function resetAppArtCache() {
    cache.clear();
}
