import { useCallback, useEffect, useMemo, useState } from 'react';
import { getAllStats } from '../../hooks/Cache';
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

    // Recomputed with the rows rather than inside the view, so the footnote can
    // never disagree with the list it is describing.
    const totals: LibraryTotals = useMemo(() => totalsFor(rows), [rows]);

    const update = useCallback((patch: Partial<LibraryFilters>) => {
        setFilters((current) => ({ ...current, ...patch }));
    }, []);

    return {
        rows,
        totals,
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
