import {
    getAutoFetch,
    getOverrides,
    getStats,
    librarySnapshotKey,
    getCache,
    updateCache,
} from '../hooks/Cache';
import {
    getLibraryApps,
    isLibrarySettled,
    LibraryApp,
    selectNewApps,
} from './library';
import {
    isStale,
    mayReplace,
    resolveStats,
    shouldRetry,
} from './statsResolver';
import type { NoCorsFetch } from './hltbClient';

/**
 * Filling HLTB times for a whole library.
 *
 * HLTB has no bulk endpoint, so this is one search per game, paced by the queue
 * in hltbClient. A 500-game library therefore takes several minutes. That is
 * acceptable in the background; what is not acceptable is doing it without
 * being asked, so a full pass only ever runs from an explicit action.
 *
 * Newly added games are different: a handful of requests after installing
 * something is proportionate, and it is what keeps a sorted library from
 * quietly going out of date. The distinction is held by the stored snapshot --
 * see `syncNewGames`.
 */

export type BackfillProgress = {
    running: boolean;
    done: number;
    total: number;
    /** Title currently being looked up, for the progress line. */
    current: string;
    /** Games that ended with no usable time, for an honest summary. */
    missed: number;
    cancelled: boolean;
    /**
     * Games HLTB could not be reached for, counted apart from `missed`.
     *
     * The distinction is the whole point: "400 games have no HLTB entry" and
     * "we never got through to HLTB" look identical in a count of misses, and
     * only one of them is the user's problem to act on.
     */
    unreachable: number;
    /**
     * True once a pass has actually been started in this session.
     *
     * Distinguishes "no run has happened yet" from "a run finished and had
     * nothing to do", which are both a total of zero and must not look alike.
     */
    ran: boolean;
    /** Why, from the first failure. Empty when nothing was unreachable. */
    unreachableDetail: string;
    /**
     * Set when the run gave up early because HLTB was clearly unavailable
     * rather than merely unhelpful.
     */
    abortedUnreachable: boolean;
};

type Listener = (progress: BackfillProgress) => void;

/**
 * Consecutive unreachable lookups before a run gives up.
 *
 * Small on purpose. If the first few games in a row cannot be looked up, the
 * site or the connection is down, and the remaining several hundred requests
 * will neither succeed nor tell the user anything new -- they will just take
 * ten minutes and hammer someone else's server while doing it.
 */
export const UNREACHABLE_GIVE_UP = 5;

const IDLE: BackfillProgress = {
    running: false,
    done: 0,
    total: 0,
    current: '',
    missed: 0,
    cancelled: false,
    unreachable: 0,
    unreachableDetail: '',
    abortedUnreachable: false,
    ran: false,
};

let progress: BackfillProgress = { ...IDLE };
let cancelRequested = false;
const listeners = new Set<Listener>();

function emit() {
    const snapshot = { ...progress };
    for (const listener of listeners) {
        try {
            listener(snapshot);
        } catch {
            // A broken subscriber must not stop the run.
        }
    }
}

export function subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener({ ...progress });
    return () => {
        listeners.delete(listener);
    };
}

export function getProgress(): BackfillProgress {
    return { ...progress };
}

export function cancel() {
    if (progress.running) cancelRequested = true;
}

/** Games that need a lookup: uncached, stale, or a near-miss worth re-trying. */
async function selectPending(apps: LibraryApp[]): Promise<LibraryApp[]> {
    const pending: LibraryApp[] = [];
    for (const app of apps) {
        const cached = await getStats(`${app.appId}`);
        if (!cached) {
            pending.push(app);
            continue;
        }
        if (!shouldRetry(cached)) continue;
        if (cached.outcome === 'below-threshold' || isStale(cached)) {
            pending.push(app);
        }
    }
    return pending;
}

async function runQueue(
    fetchNoCors: NoCorsFetch,
    apps: LibraryApp[]
): Promise<BackfillProgress> {
    progress = {
        running: true,
        done: 0,
        total: apps.length,
        current: '',
        missed: 0,
        cancelled: false,
        unreachable: 0,
        unreachableDetail: '',
        abortedUnreachable: false,
        ran: true,
    };
    cancelRequested = false;
    emit();

    const overrides = await getOverrides();

    for (const app of apps) {
        if (cancelRequested) {
            progress = { ...progress, cancelled: true };
            break;
        }
        progress = { ...progress, current: app.title };
        emit();

        try {
            const previous = await getStats(`${app.appId}`);
            const resolved = await resolveStats({
                fetchNoCors,
                appId: app.appId,
                rawTitle: app.title,
                overrides,
                previous,
                fromBackfill: true,
            });
            /*
              Guarded rather than written unconditionally. This line is where a
              library's worth of good times was previously replaced with zeros:
              every lookup during an outage resolved to "no times", and each one
              overwrote a perfectly good cached row on its way past.
            */
            if (mayReplace(resolved, previous)) {
                await updateCache(`${app.appId}`, resolved);
            }

            if (resolved.outcome === 'unreachable') {
                progress = {
                    ...progress,
                    unreachable: progress.unreachable + 1,
                    unreachableDetail:
                        progress.unreachableDetail ||
                        resolved.unreachableDetail ||
                        'could not reach HowLongToBeat',
                };
            } else if (resolved.outcome !== 'matched') {
                progress = { ...progress, missed: progress.missed + 1 };
            }
        } catch {
            // One failed lookup is not a reason to abandon the rest; the row is
            // simply left uncached and picked up by the next pass.
            progress = { ...progress, missed: progress.missed + 1 };
        }

        progress = { ...progress, done: progress.done + 1 };
        emit();

        /*
          Stop early when HLTB is plainly unavailable rather than grinding
          through hundreds more games to fail identically. The threshold is on
          consecutive failures from the start of the run, so a single flaky
          request does not end a pass that is otherwise working.
        */
        if (
            progress.unreachable >= UNREACHABLE_GIVE_UP &&
            progress.unreachable === progress.done
        ) {
            progress = { ...progress, abortedUnreachable: true };
            break;
        }
    }

    progress = { ...progress, running: false, current: '' };
    emit();
    return { ...progress };
}

/** Fill in every game that needs it. Only ever called from an explicit action. */
export async function runFullBackfill(
    fetchNoCors: NoCorsFetch
): Promise<BackfillProgress> {
    if (progress.running) return { ...progress };
    const apps = getLibraryApps();
    const pending = await selectPending(apps);
    // Record the library as seen even when nothing needs fetching, so the
    // watcher does not later treat the whole library as new.
    await saveSnapshot(apps);
    return runQueue(fetchNoCors, pending);
}

/** Fill in one game now, e.g. straight after a manual correction. */
export async function refreshOne(
    fetchNoCors: NoCorsFetch,
    app: LibraryApp
): Promise<void> {
    const overrides = await getOverrides();
    const previous = await getStats(`${app.appId}`);
    const resolved = await resolveStats({
        fetchNoCors,
        appId: app.appId,
        rawTitle: app.title,
        overrides,
        previous,
    });
    /*
      Same guard as the bulk pass. The correction itself is stored separately
      and has already been saved by the caller, so when HLTB is unreachable the
      right outcome is to leave the cached row alone and let the times fill in
      on a later lookup -- not to blank the row the user was trying to fix.
    */
    if (mayReplace(resolved, previous)) {
        await updateCache(`${app.appId}`, resolved);
    }
}

async function saveSnapshot(apps: LibraryApp[]): Promise<void> {
    await updateCache(
        librarySnapshotKey,
        apps.map((app) => app.appId)
    );
}

async function loadSnapshot(): Promise<number[] | null> {
    const stored = await getCache<number[]>(librarySnapshotKey);
    return Array.isArray(stored) ? stored : null;
}

/**
 * Hard ceiling on an automatic fetch.
 *
 * Anything larger is not "some games were added", it is a bad snapshot or a
 * first-time library, and it gets left to the manual button. Without this cap a
 * single wrong snapshot turns into hundreds of requests at every startup, which
 * is enough sustained traffic through Decky's socket to make SteamUI stop
 * responding -- and because it repeats on each launch, Steam never recovers on
 * its own.
 */
export const AUTO_FETCH_MAX = 25;

/** Library size seen on the previous tick, to detect a still-filling store. */
let lastSeenCount: number | null = null;

/**
 * Fetch times for games that have appeared since the last check.
 *
 * Returns null when it does nothing. Deliberately conservative: it must never
 * be the reason a user's Steam is busy at startup.
 */
export async function syncNewGames(
    fetchNoCors: NoCorsFetch
): Promise<BackfillProgress | null> {
    if (progress.running) return null;
    // Read every tick rather than captured at load, so turning the setting on
    // or off takes effect without restarting Steam.
    if (!(await getAutoFetch())) return null;

    const apps = getLibraryApps();
    const settled = isLibrarySettled(apps.length, lastSeenCount);
    lastSeenCount = apps.length;
    if (!settled) return null;

    const snapshot = await loadSnapshot();
    if (snapshot === null) {
        // First time: record what is already there and fetch nothing.
        await saveSnapshot(apps);
        return null;
    }

    const added = selectNewApps(apps, snapshot);
    await saveSnapshot(apps);
    if (!added.length) return null;

    if (added.length > AUTO_FETCH_MAX) {
        // Almost certainly a stale or partial snapshot rather than a real burst
        // of new games. Recording the library above means this self-corrects,
        // and the user can fill the gap deliberately.
        return null;
    }

    const pending = await selectPending(added);
    if (!pending.length) return null;
    return runQueue(fetchNoCors, pending);
}

/**
 * Watch for library changes and fetch times for anything new.
 *
 * Polled rather than driven by Steam's app-overview events: those fire for
 * reasons unrelated to the library growing (playtime updates, install
 * progress), and a diff against the snapshot is both cheap and authoritative.
 *
 * Returns an unsubscribe for onDismount.
 */
export function startLibraryWatcher(
    fetchNoCors: NoCorsFetch,
    intervalMs = 60_000
): () => void {
    let stopped = false;

    const tick = () => {
        if (stopped) return;
        try {
            // syncNewGames checks the opt-in itself and returns immediately
            // when it is off, so no work happens on a disabled tick.
            void syncNewGames(fetchNoCors).catch(() => undefined);
        } catch {
            // A watcher must never be able to take the plugin down with it.
        }
    };

    // Deliberately late: at plugin load the collection store is usually still
    // filling, and the settled check above needs a prior reading anyway.
    const initial = setTimeout(tick, 30_000);
    const timer = setInterval(tick, intervalMs);

    return () => {
        stopped = true;
        clearTimeout(initial);
        clearInterval(timer);
    };
}

/** Test seam: forget all progress, subscribers and library readings. */
export function resetForTests() {
    progress = { ...IDLE };
    cancelRequested = false;
    listeners.clear();
    lastSeenCount = null;
}
