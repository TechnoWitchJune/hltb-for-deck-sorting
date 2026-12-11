import { useCallback, useEffect, useMemo, useState } from 'react';
import { getAllStats, getLibraryView, libraryViewKey } from '../../hooks/Cache';
import { useCachedSetting } from '../../hooks/useCachedSetting';
import { DEFAULT_LIBRARY_VIEW, LibraryView } from '../../services/libraryView';
import { resetAppArtCache } from '../../services/appArt';
import { HLTBStats } from '../../hooks/GameInfoData';
import {
    collectionMembers,
    getCollections,
    getLibraryApps,
    isLibraryReadable,
    LibraryApp,
    LibraryCollection,
} from '../../services/library';
import {
    DEFAULT_FILTERS,
    LibraryFilters,
    LibraryRow,
    LibraryTotals,
    prepareRows,
    totalsFor,
} from '../../services/librarySort';

/**
 * The library joined with cached HLTB times, filtered and sorted.
 *
 * Reads the library and the cache once per refresh rather than per keystroke:
 * filtering and sorting are pure and run against the in-memory snapshot, so
 * dragging a slider does not re-read IndexedDB for several hundred games.
 */
export const useLibraryRows = () => {
    const [apps, setApps] = useState<LibraryApp[]>([]);
    const [stats, setStats] = useState<Record<string, HLTBStats>>({});
    const [collections, setCollections] = useState<LibraryCollection[]>([]);
    const [filters, setFilters] = useState<LibraryFilters>(DEFAULT_FILTERS);
    const [loading, setLoading] = useState(true);
    const [readable, setReadable] = useState(true);

    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            setReadable(isLibraryReadable());
            // Artwork may have been changed since the last read, and a refresh is
            // the user asking for current information.
            resetAppArtCache();
            setApps(getLibraryApps());
            setCollections(getCollections());
            setStats(await getAllStats());
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const rows: LibraryRow[] = useMemo(
        () =>
            prepareRows(
                apps,
                stats,
                filters,
                collectionMembers(collections, filters.collection)
            ),
        [apps, stats, filters, collections]
    );

    /*
      A stored view preference rather than component state, so the choice
      survives leaving the page -- and read through useCachedSetting, so it
      updates live like every other setting.
    */
    const view = useCachedSetting<LibraryView>(
        libraryViewKey,
        getLibraryView,
        DEFAULT_LIBRARY_VIEW
    );

    // Recomputed with the rows rather than inside the view, so the footnote can
    // never disagree with the list it is describing.
    const totals: LibraryTotals = useMemo(() => totalsFor(rows), [rows]);

    const update = useCallback((patch: Partial<LibraryFilters>) => {
        setFilters((current) => ({ ...current, ...patch }));
    }, []);

    return {
        rows,
        totals,
        view,
        collections,
        totalApps: apps.length,
        filters,
        update,
        reset: () => setFilters(DEFAULT_FILTERS),
        refresh,
        loading,
        readable,
    };
};
