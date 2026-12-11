/**
 * Who to tell when a stored value changes.
 *
 * The stats block on a game's page and the settings in the Quick Access panel
 * are two separate React trees that never share a provider, so a hook in one
 * had no way of hearing about a write made by the other: every setting was read
 * once on mount and then stale, and a style change only showed up after the
 * game page was navigated away from and back.
 *
 * Deliberately a plain emitter with no dependencies rather than a React
 * context: the writes come from functions in services/ as well as from
 * components, and keeping it free of localforage is what lets it be tested
 * without a browser storage backend.
 */

type CacheListener = (key: string) => void;

const listeners = new Set<CacheListener>();

/** Subscribe to writes. Returns an unsubscribe for an effect's cleanup. */
export function subscribeToCache(listener: CacheListener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Announce that `key` was written. Never throws. */
export function notifyCacheChange(key: string) {
    /*
      Copied before iterating, because a listener may unsubscribe itself in
      response -- which a React effect cleanup does -- and that would otherwise
      mutate the set mid-loop.
    */
    for (const listener of [...listeners]) {
        try {
            listener(key);
        } catch {
            // A broken subscriber must not fail the write that triggered it,
            // nor stop the other subscribers from hearing about it.
        }
    }
}

/** Test seam: drop every subscriber. */
export function resetCacheListeners() {
    listeners.clear();
}

/** How many subscribers are attached. For leak checks in tests. */
export function cacheListenerCount(): number {
    return listeners.size;
}
