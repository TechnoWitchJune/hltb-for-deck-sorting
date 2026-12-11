import {
    ButtonItem,
    DialogButton,
    Dropdown,
    Focusable,
    PanelSection,
    PanelSectionRow,
    gamepadTabbedPageClasses,
    scrollClasses,
    SliderField,
    TextField,
} from '@decky/ui';
import { useState } from 'react';
import useLocalization from '../../hooks/useLocalization';
import {
    formatTotalHours,
    LibraryRow,
    SortDirection,
    SortKey,
} from '../../services/librarySort';
import { ROW_ART_SIZE, ROW_LAYOUT, RowArt } from '../../services/libraryView';
import { libraryViewKey, updateCache } from '../../hooks/Cache';
import { useLibraryRows } from './useLibraryRows';
import { LibraryRowItem } from './LibraryRowItem';
import { FixMatchDialog } from './FixMatchDialog';

/** Hours shown on the range sliders. Above the top stop the range is unbounded. */
const MAX_RANGE_HOURS = 120;

/**
 * Rows rendered at once.
 *
 * Each row is a Focusable, and every one registers with Steam's gamepad
 * navigation tree. A few hundred at once is slow enough to lock up the UI, so
 * the list is capped and extended on request rather than virtualised, which
 * would mean reimplementing focus handling.
 */
const PAGE_SIZE = 50;

/**
 * Steam's scroll classes, if this client has them.
 *
 * scrollClasses is resolved by searching SteamUI's class modules, so it can
 * legitimately come back without the keys this needs. Falling back to an empty
 * string leaves the inline overflow rule doing the work on its own: scrolling
 * by touch still works, only the gamepad focus-following is lost, which is a
 * far better failure than a blank page.
 */
function resolveScrollClassName(): string {
    try {
        const classes = scrollClasses;
        const names = [classes?.ScrollPanel, classes?.ScrollY].filter(
            (name): name is string => typeof name === 'string' && !!name
        );
        return names.join(' ');
    } catch {
        return '';
    }
}

const scrollClassName = resolveScrollClassName();

/**
 * Room to leave at the top for Steam's own header, which overlays this page.
 *
 * Steam publishes the height as a value on its tabbed-page class module --
 * keys like `headerHeight` there are CSS lengths rather than class names -- so
 * the real number is used when it is readable and a measured-by-eye default
 * when it is not. Hardcoding 40px alone would be wrong the moment the header
 * changes or the window is a different size.
 *
 * Validated as a length rather than trusted: this is the same
 * sniff-the-minified-modules lookup as the scroll classes, so it can return a
 * class name, undefined, or something else entirely.
 */
function resolveHeaderHeight(): string {
    const FALLBACK = '48px';
    try {
        const value = gamepadTabbedPageClasses?.headerHeight;
        if (typeof value !== 'string') return FALLBACK;
        // A CSS length, e.g. "40px" or "2.5rem". Anything else -- most likely a
        // generated class name -- is not usable as a size.
        return /^\d+(\.\d+)?(px|rem|em|vh)$/.test(value.trim())
            ? value.trim()
            : FALLBACK;
    } catch {
        return FALLBACK;
    }
}

const headerHeight = resolveHeaderHeight();

/*
  Vertical breathing room under a row of bare Dropdowns.

  PanelSectionRow takes no style of its own, and a Dropdown is not a Field, so
  these rows arrive with none of the padding that SliderField and TextField
  bring with them -- which left the artwork, collection and range controls
  stacked flush against each other.
*/
const CONTROL_ROW = { marginBottom: '0.6em' } as const;

export const LibraryPage = () => {
    const lang = useLocalization();
    const {
        rows,
        totals,
        view,
        collections,
        totalApps,
        filters,
        update,
        reset,
        refresh,
        loading,
        readable,
    } = useLibraryRows();
    const [fixing, setFixing] = useState<LibraryRow | null>(null);
    const [shown, setShown] = useState(PAGE_SIZE);

    // Any filter change should start from the top of the list again.
    const updateFilters = (patch: Parameters<typeof update>[0]) => {
        setShown(PAGE_SIZE);
        update(patch);
    };

    const visible = rows.slice(0, shown);

    const sortOptions: { data: SortKey; label: string }[] = [
        { data: 'main', label: lang('mainStory') },
        { data: 'mainPlus', label: lang('mainPlusExtras') },
        { data: 'complete', label: lang('completionist') },
        { data: 'allStyles', label: lang('allStyles') },
        { data: 'name', label: lang('sortByName') },
    ];
    const directionOptions: { data: SortDirection; label: string }[] = [
        { data: 'asc', label: lang('shortestFirst') },
        { data: 'desc', label: lang('longestFirst') },
    ];
    /*
      '' is the whole library. Only shown at all when the user actually has
      collections, since a dropdown whose only entry is "All" is just noise.
    */
    const collectionOptions: { data: string; label: string }[] = [
        { data: '', label: lang('filterAllCollections') },
        ...collections.map((collection) => ({
            data: collection.id,
            label: `${collection.name} (${collection.appIds.length})`,
        })),
    ];

    const rowArtOptions: { data: RowArt; label: string }[] = [
        { data: 'icon', label: lang('rowArtIcon') },
        { data: 'capsule', label: lang('rowArtCapsule') },
        { data: 'none', label: lang('rowArtNone') },
    ];

    // Keeps the column header's spacer in step with the rows' art slot.
    const artSlotWidth = ROW_ART_SIZE[view.rowArt].width;

    const maxSliderValue = Number.isFinite(filters.maxHours)
        ? Math.min(MAX_RANGE_HOURS, filters.maxHours)
        : MAX_RANGE_HOURS;

    return (
        /*
          The scroll container, and the reason this page was previously stuck
          on its first screen.

          PanelSection and PanelSectionRow accept only `children` -- no style,
          no className. They are Quick Access panel primitives that assume an
          enclosing element is already scrolling, and manage no height or
          overflow themselves, so nothing in this subtree created a scroll
          container and everything past the first screen was simply unreachable
          except by pushing focus into it with the d-pad.

          Built from Steam's own scroll classes rather than @decky/ui's
          ScrollPanelGroup. Those components are typed with children alone and
          are located by matching strings inside minified SteamUI render
          functions at import time; a miss leaves them undefined, and rendering
          undefined as a component throws. That is not hypothetical here --
          decky-frontend-lib's equivalent lookup for ScrollPanel is what used to
          throw at module scope and take the whole plugin down. A missing class
          name degrades to a plain scrolling div instead, which is why the
          classes are resolved defensively below.

          The classes matter beyond overflow: they are what Steam's gamepad
          focus handling recognises, so the view follows the focus instead of
          leaving it to move off screen.
        */
        <Focusable
            className={scrollClassName}
            flow-children="column"
            style={{
                height: '100%',
                // Without this a flex child refuses to shrink below its content
                // and scrolls nothing, whatever the overflow says.
                minHeight: 0,
                overflowY: 'scroll',
                margin: '0 1.5em',
                /*
                  Steam's header overlays this route, so the first control was
                  sitting underneath it. The extra 8px is breathing room rather
                  than part of the measurement.
                */
                paddingTop: `calc(${headerHeight} + 8px)`,
                paddingBottom: '2em',
            }}
        >
            {fixing && (
                <FixMatchDialog
                    row={fixing}
                    onClose={() => setFixing(null)}
                    onSaved={() => {
                        setFixing(null);
                        void refresh();
                    }}
                />
            )}

            <PanelSection title={lang('sortAndFilter')}>
                <PanelSectionRow>
                    <Focusable
                        style={{
                            display: 'flex',
                            gap: '0.5em',
                            ...CONTROL_ROW,
                        }}
                    >
                        <Dropdown
                            rgOptions={sortOptions}
                            selectedOption={filters.sortKey}
                            onChange={(o) => updateFilters({ sortKey: o.data })}
                            strDefaultLabel={lang('sortBy')}
                        />
                        <Dropdown
                            rgOptions={directionOptions}
                            selectedOption={filters.direction}
                            onChange={(o) =>
                                updateFilters({ direction: o.data })
                            }
                            strDefaultLabel={lang('sortDirection')}
                        />
                    </Focusable>
                </PanelSectionRow>
                <PanelSectionRow>
                    <TextField
                        label={lang('searchTitles')}
                        value={filters.search}
                        bShowClearAction={true}
                        onChange={(e) =>
                            updateFilters({
                                search: String(e?.target?.value ?? ''),
                            })
                        }
                    />
                </PanelSectionRow>
                {/*
                  The source, installed and HLTB-data dropdowns used to sit
                  here. They are gone rather than defaulted: all three were
                  only ever wanted at "all". The filtering itself is still in
                  librarySort, where it stays covered by tests and available to
                  a future view -- nothing can now set it to anything but
                  "all", so the behaviour is exactly that.
                */}
                <PanelSectionRow>
                    <Focusable style={CONTROL_ROW}>
                        <Dropdown
                            rgOptions={rowArtOptions}
                            selectedOption={view.rowArt}
                            onChange={(o) =>
                                void updateCache(libraryViewKey, {
                                    ...view,
                                    rowArt: o.data as RowArt,
                                })
                            }
                            strDefaultLabel={lang('rowArt')}
                        />
                    </Focusable>
                </PanelSectionRow>
                {collections.length > 0 && (
                    <PanelSectionRow>
                        <Focusable style={CONTROL_ROW}>
                            <Dropdown
                                rgOptions={collectionOptions}
                                selectedOption={filters.collection}
                                onChange={(o) =>
                                    updateFilters({ collection: o.data })
                                }
                                strDefaultLabel={lang('filterCollection')}
                            />
                        </Focusable>
                    </PanelSectionRow>
                )}
                {filters.sortKey !== 'name' && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('minHours')}
                            description={`${filters.minHours} ${lang('hours')}`}
                            value={filters.minHours}
                            min={0}
                            max={MAX_RANGE_HOURS}
                            step={1}
                            showValue={false}
                            onChange={(minHours: number) =>
                                updateFilters({ minHours })
                            }
                        />
                    </PanelSectionRow>
                )}
                {filters.sortKey !== 'name' && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('maxHours')}
                            description={
                                maxSliderValue >= MAX_RANGE_HOURS
                                    ? lang('noUpperLimit')
                                    : `${maxSliderValue} ${lang('hours')}`
                            }
                            value={maxSliderValue}
                            min={0}
                            max={MAX_RANGE_HOURS}
                            step={1}
                            showValue={false}
                            onChange={(value: number) =>
                                update({
                                    // The top stop means "no limit" rather than
                                    // exactly 120 hours, so a long game is never
                                    // silently excluded by a slider at its end.
                                    maxHours:
                                        value >= MAX_RANGE_HOURS
                                            ? Number.POSITIVE_INFINITY
                                            : value,
                                })
                            }
                        />
                    </PanelSectionRow>
                )}
                <PanelSectionRow>
                    <ButtonItem layout="below" onClick={reset}>
                        {lang('resetFilters')}
                    </ButtonItem>
                </PanelSectionRow>
            </PanelSection>

            <PanelSection>
                {/*
                  Just the count. The totals used to sit at the far right of
                  this line, which read as floating: they lined up with nothing
                  in the table underneath. They are now in the column header
                  below, directly over the figures they total.
                */}
                <PanelSectionRow>
                    <div
                        style={{
                            padding: `0 ${ROW_LAYOUT.paddingX}`,
                            textTransform: 'uppercase',
                            fontSize: '0.9em',
                            opacity: 0.8,
                        }}
                    >
                        {`${lang('games')} (${visible.length}/${
                            rows.length
                        } of ${totalApps})`}
                    </div>
                </PanelSectionRow>

                {!readable && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>
                            {lang('libraryUnreadable')}
                        </div>
                    </PanelSectionRow>
                )}
                {loading && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>{lang('loading')}</div>
                    </PanelSectionRow>
                )}
                {!loading && readable && rows.length === 0 && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>{lang('noMatches')}</div>
                    </PanelSectionRow>
                )}

                {/*
                  Column header, doubling as the totals row.

                  Each figure sits directly above the column it totals, which
                  is what the old right-floated heading could not do. It also
                  carries a spacer for the artwork slot -- without one, every
                  label sat a slot's width left of its own column.
                */}
                {rows.length > 0 && (
                    <PanelSectionRow>
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'flex-end',
                                gap: ROW_LAYOUT.gap,
                                padding: `0 ${ROW_LAYOUT.paddingX}`,
                                marginBottom: '0.3em',
                                paddingBottom: '0.3em',
                                borderBottom:
                                    '1px solid rgba(255, 255, 255, 0.12)',
                                fontSize: '0.75em',
                            }}
                        >
                            {artSlotWidth > 0 && (
                                <div
                                    style={{
                                        flex: `0 0 ${artSlotWidth}px`,
                                        width: artSlotWidth,
                                    }}
                                />
                            )}
                            <div
                                style={{
                                    flex: '1 1 auto',
                                    minWidth: 0,
                                    textTransform: 'uppercase',
                                    opacity: 0.6,
                                }}
                            >
                                {lang('games')}
                            </div>
                            {(
                                [
                                    ['main', 'mainShort', totals.main],
                                    [
                                        'mainPlus',
                                        'mainPlusShort',
                                        totals.mainPlus,
                                    ],
                                    [
                                        'complete',
                                        'completeShort',
                                        totals.complete,
                                    ],
                                    [
                                        'allStyles',
                                        'allStylesShort',
                                        totals.allStyles,
                                    ],
                                ] as const
                            ).map(([key, labelKey, total]) => {
                                // Matches the row cells, so the column being
                                // sorted on is emphasised all the way down.
                                const sorted = filters.sortKey === key;
                                return (
                                    <div
                                        key={key}
                                        style={{
                                            minWidth: ROW_LAYOUT.statWidth,
                                            textAlign: 'right',
                                        }}
                                    >
                                        <div
                                            style={{
                                                textTransform: 'uppercase',
                                                opacity: sorted ? 0.9 : 0.6,
                                            }}
                                        >
                                            {lang(labelKey)}
                                        </div>
                                        <div
                                            style={{
                                                fontVariantNumeric:
                                                    'tabular-nums',
                                                fontWeight: sorted ? 700 : 400,
                                                opacity: sorted ? 1 : 0.75,
                                                whiteSpace: 'nowrap',
                                            }}
                                        >
                                            {total.games > 0
                                                ? formatTotalHours(
                                                      total.seconds
                                                  )
                                                : '--'}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </PanelSectionRow>
                )}

                <Focusable style={{ display: 'flex', flexDirection: 'column' }}>
                    {visible.map((row) => (
                        <LibraryRowItem
                            key={row.app.appId}
                            row={row}
                            sortKey={filters.sortKey}
                            rowArt={view.rowArt}
                            onFix={setFixing}
                        />
                    ))}
                </Focusable>

                <PanelSectionRow>
                    <Focusable style={{ display: 'flex', gap: '0.5em' }}>
                        {shown < rows.length && (
                            <DialogButton
                                onClick={() => setShown((n) => n + PAGE_SIZE)}
                            >
                                {lang('showMore')}
                            </DialogButton>
                        )}
                        <DialogButton onClick={() => void refresh()}>
                            {lang('refresh')}
                        </DialogButton>
                    </Focusable>
                </PanelSectionRow>

                {/*
                  Totals for the whole filtered list, not just the rows drawn
                  so far -- "show more" is a rendering cap and must not change
                  what the sum means.

                  Each line carries its own game count because the four stats
                  have different coverage on HLTB, and a backlog estimate that
                  quietly sums 80 games while implying 200 is worse than no
                  estimate at all.
                */}
                {rows.length > 0 && (
                    <PanelSectionRow>
                        <div
                            style={{
                                marginTop: '0.75em',
                                paddingTop: '0.5em',
                                borderTop: '1px solid rgba(255,255,255,0.12)',
                                fontSize: '0.8em',
                                opacity: 0.75,
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'baseline',
                                    justifyContent: 'space-between',
                                    gap: '1em',
                                    textTransform: 'uppercase',
                                    marginBottom: '0.4em',
                                }}
                            >
                                <span>{lang('totalsHeading')}</span>
                                {totals.withoutData > 0 && (
                                    <span style={{ opacity: 0.8 }}>
                                        {`${totals.withoutData} ${lang(
                                            'totalsNoData'
                                        )}`}
                                    </span>
                                )}
                            </div>
                            {/*
                              Four columns rather than four stacked rows. The
                              numbers are being compared with each other, so
                              side by side is the arrangement that lets you do
                              that -- and it costs a quarter of the height,
                              which is what was pushing this off screen.
                            */}
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '0.75em',
                                }}
                            >
                                {(
                                    [
                                        ['mainShort', totals.main],
                                        ['mainPlusShort', totals.mainPlus],
                                        ['completeShort', totals.complete],
                                        ['allStylesShort', totals.allStyles],
                                    ] as const
                                ).map(([labelKey, total]) => (
                                    <div
                                        key={labelKey}
                                        style={{
                                            flex: '1 1 0',
                                            minWidth: 0,
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '0.1em',
                                        }}
                                    >
                                        <span
                                            style={{
                                                textTransform: 'uppercase',
                                                opacity: 0.7,
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                            }}
                                        >
                                            {lang(labelKey)}
                                        </span>
                                        <span
                                            style={{
                                                fontWeight: 700,
                                                fontVariantNumeric:
                                                    'tabular-nums',
                                            }}
                                        >
                                            {formatTotalHours(total.seconds)}
                                        </span>
                                        <span style={{ opacity: 0.7 }}>
                                            {`${total.games}/${totals.rows}`}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </PanelSectionRow>
                )}
            </PanelSection>
        </Focusable>
    );
};
