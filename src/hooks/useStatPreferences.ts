import { getStatPreferences, statPreferencesKey, updateCache } from './Cache';
import { useCachedSetting } from './useCachedSetting';

export type StatPreferences = {
    showMain: boolean;
    showMainPlus: boolean;
    showComplete: boolean;
    showAllStyles: boolean;
};

export const DEFAULT_STAT_PREFERENCES: StatPreferences = {
    showMain: true,
    showMainPlus: true,
    showComplete: true,
    showAllStyles: true,
};

/**
 * Merged with the defaults so a toggle added in a later version does not read
 * back as undefined. Module-level because useCachedSetting needs a stable
 * reference.
 */
const readStatPreferences = async (): Promise<StatPreferences> => ({
    ...DEFAULT_STAT_PREFERENCES,
    ...((await getStatPreferences()) ?? {}),
});

/**
 * The stat toggles, shared by the settings panel and the stats block.
 *
 * The stored value is the only state. An earlier version kept a local copy and
 * updated it optimistically alongside the write, which is a divergence waiting
 * to happen -- and before that it mutated the state object in place
 * (`preferences.showMain = !preferences.showMain`), which saved the new value
 * but left the reference unchanged, so the switch did not move until the panel
 * was reopened. Writing and then re-reading through the cache's change
 * notification keeps one source of truth and updates both trees at once, at the
 * cost of an IndexedDB round trip per toggle.
 */
export const useStatPreferences = () => {
    const preferences = useCachedSetting<StatPreferences>(
        statPreferencesKey,
        readStatPreferences,
        DEFAULT_STAT_PREFERENCES
    );

    const setPreferences = (patch: Partial<StatPreferences>) => {
        void updateCache(statPreferencesKey, { ...preferences, ...patch });
    };

    return { ...preferences, setPreferences };
};
