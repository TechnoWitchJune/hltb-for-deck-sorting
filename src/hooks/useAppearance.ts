import { useEffect, useState } from 'react';
import { appearanceKey, getAppearance, updateCache } from './Cache';
import { DEFAULT_APPEARANCE, HLTBAppearance } from '../services/appearance';
import { useCachedSetting } from './useCachedSetting';

// Re-exported so existing imports from this module keep working.
export {
    DEFAULT_APPEARANCE,
    FONT_CHOICES,
    appearanceVars,
    normalizeHex,
    toRgba,
} from '../services/appearance';
export type { HLTBAppearance } from '../services/appearance';

export const useAppearance = () =>
    useCachedSetting<HLTBAppearance>(
        appearanceKey,
        getAppearance,
        DEFAULT_APPEARANCE
    );

/**
 * Appearance plus a persisting updater, for the settings screen.
 *
 * Holds its own state rather than reading through useCachedSetting, which is
 * what every other settings hook now does. That is deliberate: this is the hook
 * driving the sliders, and re-reading storage on each of its own writes would
 * let a value resolve behind a newer one mid-drag and snap the slider backwards.
 * It owns the value while the panel is open; everything else listens.
 */
export const useAppearanceState = (): [
    HLTBAppearance,
    (patch: Partial<HLTBAppearance>) => void,
    () => void
] => {
    const [appearance, setAppearance] =
        useState<HLTBAppearance>(DEFAULT_APPEARANCE);
    useEffect(() => {
        const getData = async () => {
            setAppearance(await getAppearance());
        };
        getData();
    }, []);

    const update = (patch: Partial<HLTBAppearance>) => {
        /*
          The write is kept out of the state updater. React may invoke an
          updater more than once for a single update, and now that a write
          announces itself to the stats block, doing it in there meant one
          slider step could re-render the game page twice.
        */
        const next = { ...appearance, ...patch };
        setAppearance(next);
        void updateCache(appearanceKey, next);
    };

    const reset = () => {
        setAppearance(DEFAULT_APPEARANCE);
        void updateCache(appearanceKey, DEFAULT_APPEARANCE);
    };

    return [appearance, update, reset];
};
