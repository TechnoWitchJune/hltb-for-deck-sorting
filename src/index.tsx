import { definePlugin, fetchNoCors, routerHook } from '@decky/api';
import { staticClasses } from '@decky/ui';
import { FaGamepad } from 'react-icons/fa';
import { patchAppPage } from './patches/LibraryApp';
import { QuickAccessView } from './components/QuickAccessView/QuickAccessView';
import contextMenuPatch, {
    findLibraryContextMenu,
} from './patches/LibraryContextMenu';
import { LoadingScreen } from './components/LoadingScreen';
import { LibraryPage } from './components/LibraryPage/LibraryPage';
import { startLibraryWatcher } from './services/backfill';
import { LIBRARY_ROUTE, LOADING_ROUTE } from './routes';
import { ensureStyleSheet, removeStyleSheet } from './services/styleSheet';

/**
 * Run a load-time step without letting it take the whole plugin down.
 *
 * These patches reach into SteamUI internals that change between client
 * builds. Left unguarded, one of them throwing aborts definePlugin and Decky
 * reports the plugin as broken instead of loading the parts that still work --
 * so a single stale selector costs every feature.
 */
function attempt<T>(label: string, fn: () => T): T | undefined {
    try {
        return fn();
    } catch (error) {
        console.error(`[HLTB for Deck Sorting] ${label} failed:`, error);
        return undefined;
    }
}

export default definePlugin(() => {
    /*
      Before anything can render. The stats block's stylesheet belongs to the
      document, not to the component: rendered as a <style> inside the panel, it
      left and re-entered the document every time the panel was unspliced and
      respliced, which invalidates style for the whole page -- on the same frames
      Steam animates a game launch. See services/styleSheet.ts.
    */
    attempt('stylesheet', () => ensureStyleSheet());

    const libraryContextMenuPatch = attempt('context menu patch', () =>
        contextMenuPatch(findLibraryContextMenu())
    );
    const libraryAppPagePatch = attempt('app page patch', () => patchAppPage());

    attempt('route registration', () => {
        routerHook.addRoute(LOADING_ROUTE, LoadingScreen);
        routerHook.addRoute(LIBRARY_ROUTE, () => <LibraryPage />);
    });

    /*
      Started here rather than in a component: Decky only mounts a plugin's
      content while it is the active plugin with the Quick Access panel open, so
      a watcher inside the panel would stop watching the moment the user left
      it -- which is most of the time. definePlugin runs once at loader startup
      and its closure outlives the panel.
    */
    const stopLibraryWatcher =
        attempt('library watcher', () => startLibraryWatcher(fetchNoCors)) ??
        (() => undefined);

    return {
        /*
          `name` is the identity the loader stores; `titleView` is what it
          renders. The old `title` key is not part of Decky's Plugin interface
          any more, so a plugin that only sets it appears in the Quick Access
          panel with no heading.
        */
        name: 'HLTB for Deck Sorting',
        titleView: (
            <div className={staticClasses.Title}>HLTB for Deck Sorting</div>
        ),
        icon: <FaGamepad />,
        content: <QuickAccessView />,
        onDismount() {
            attempt('watcher teardown', stopLibraryWatcher);
            attempt('context menu unpatch', () =>
                libraryContextMenuPatch?.unpatch()
            );
            attempt('route teardown', () => {
                if (libraryAppPagePatch) {
                    routerHook.removePatch(
                        '/library/app/:appid',
                        libraryAppPagePatch
                    );
                }
                routerHook.removeRoute(LOADING_ROUTE);
                routerHook.removeRoute(LIBRARY_ROUTE);
            });
            attempt('stylesheet teardown', () => removeStyleSheet());
        },
    };
});
