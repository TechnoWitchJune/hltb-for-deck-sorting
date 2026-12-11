/* Surface for test/corrections.cjs. See test/corrections.config.mjs. */
export { hoursToSeconds, parseGameId } from '../src/services/corrections';
export {
    selectNewApps,
    isLibrarySettled,
    getCollections,
} from '../src/services/library';
export { hydrateStats, STATS_SCHEMA } from '../src/hooks/GameInfoData';
export {
    subscribeToCache,
    notifyCacheChange,
    resetCacheListeners,
    cacheListenerCount,
} from '../src/services/cacheEvents';
