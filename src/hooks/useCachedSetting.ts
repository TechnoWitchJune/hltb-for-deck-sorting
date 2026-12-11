import { useEffect, useState } from 'react';
import { subscribeToCache } from './Cache';

/**
 * A stored setting, kept current when something else writes it.
 *
 * Every settings hook here used to read once in a mount effect and then never
 * again, which is why changing the style or a colour did nothing to the stats
 * block until the game page was left and reopened: the panel wrote the new
 * value, and the block went on rendering the one it had read when it mounted.
 * Subscribing closes that gap for all of them at once.
 *
 * `read` must be a stable reference -- pass a module-level function, not an
 * inline closure, or the effect will resubscribe on every render.
 */
export function useCachedSetting<T>(
    key: string,
    read: () => Promise<T>,
    initial: T
): T {
    const [value, setValue] = useState<T>(initial);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            try {
                const next = await read();
                /*
                  The guard is not just tidiness. These reads go through
                  IndexedDB, so one can still be in flight when the game page is
                  navigated away from, and resolving into an unmounted component
                  is how this used to warn.
                */
                if (!cancelled) setValue(next);
            } catch {
                // Leave the last good value in place. A failed read of a
                // preference is not worth blanking the display over.
            }
        };

        void load();
        const unsubscribe = subscribeToCache((changed) => {
            if (changed === key) void load();
        });

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, [key, read]);

    return value;
}
