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

/** What this plugin needs from Steam's art for one game. */
export type AppArt = {
    /** Small square icon. Present for most Steam games and many shortcuts. */
    iconUrl: string | null;
    /** Wide header-shaped image, for the capsule row mode. */
    capsuleUrl: string | null;
};

const NO_ART: AppArt = { iconUrl: null, capsuleUrl: null };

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
      return an array rather than a string -- see firstUrl.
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
 * Try each getter in turn, ignoring any that is absent or throws.
 *
 * Steam returns '' rather than null for art it does not have, and a missing
 * method is entirely possible on a client build that moved things, so both have
 * to fall through to the next candidate rather than being treated as an answer.
 */
function firstUrl(
    store: ArtStore,
    overview: unknown,
    getters: (keyof ArtStore)[]
): string | null {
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
            if (Array.isArray(result)) {
                for (const entry of result) {
                    const url = asUrl(entry);
                    if (url) return url;
                }
                continue;
            }
            const url = asUrl(result);
            if (url) return url;
        } catch {
            // This getter is unusable on this client; try the next.
        }
    }
    return null;
}

/** Wide art from Steam's resolved app details, if details are loaded. */
function detailsCapsule(appId: number): string | null {
    try {
        const assets =
            globalThis.appDetailsStore?.GetAppDetails?.(appId)?.libraryAssets;
        if (!assets) return null;
        return asUrl(assets.strCapsuleImage) ?? asUrl(assets.strHeroImage);
    } catch {
        return null;
    }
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
      Widest net available for the capsule, because the obvious two getters
      returned nothing on a real client.

      Order is by how well the shape fits a wide slot and how likely the art is
      to exist: the user's own landscape art, then Steam's landscape pair, then
      the hero image, then app details, and only then the vertical capsules.
      A portrait image in a 92x43 slot is cropped hard by object-fit, which is
      poor but still more recognisable than an empty box.
    */
    return {
        iconUrl: firstUrl(store, overview, ['GetIconURLForApp']),
        capsuleUrl:
            firstUrl(store, overview, [
                'GetCustomLandcapeImageURLs',
                'GetCachedLandscapeImageURLForApp',
                'GetLandscapeImageURLForApp',
                'GetCustomHeroImageURLs',
            ]) ??
            detailsCapsule(appId) ??
            firstUrl(store, overview, [
                'GetCustomVerticalCapsuleURLs',
                'GetCachedVerticalImageURLForApp',
                'GetVerticalCapsuleURLForApp',
                'GetPregeneratedVerticalCapsuleForApp',
            ]),
    };
}

/** Forget every resolved URL, so changed artwork is picked up on a refresh. */
export function resetAppArtCache() {
    cache.clear();
}
