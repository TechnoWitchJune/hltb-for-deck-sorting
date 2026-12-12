/*
  Checks library ordering and filtering.

      npx rollup -c test/librarysort.config.mjs
      node test/librarysort.cjs

  The cases that matter are about absent data. A game the matcher could not
  resolve has no time, and the tempting shortcut -- treat it as zero -- makes
  "shortest first" open with every failure and sweeps unmatched games into
  "under 5 hours". Both are tested against here.
*/

const assert = require('assert');
const s = require('./build/librarysort.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

const hours = (h) => h * 3600;

const app = (appId, title, over = {}) => ({
    appId,
    title,
    isShortcut: false,
    installed: true,
    ...over,
});

const stats = (over = {}) => ({
    mainStat: '--',
    mainPlusStat: '--',
    completeStat: '--',
    allStylesStat: '--',
    lastUpdatedAt: new Date(),
    showStats: true,
    ...over,
});

const row = (appId, title, mainHours, over = {}) => ({
    app: app(appId, title, over.app),
    stats:
        mainHours === null
            ? over.noStats
                ? null
                : stats()
            : stats({ mainSeconds: hours(mainHours), ...over.stats }),
});

const filters = (over = {}) => ({ ...s.DEFAULT_FILTERS, ...over });

// ----------------------------------------------------------------- basics

check('secondsFor reads the chosen key', () => {
    const r = row(1, 'A', 10);
    assert.strictEqual(s.secondsFor(r, 'main'), hours(10));
    assert.strictEqual(s.secondsFor(r, 'complete'), 0);
});
check('secondsFor treats a null stats row as unknown', () => {
    assert.strictEqual(s.secondsFor(row(1, 'A', null, { noStats: true }), 'main'), 0);
});
check('hasAnyTime looks across every key', () => {
    assert.strictEqual(s.hasAnyTime(row(1, 'A', null)), false);
    assert.strictEqual(
        s.hasAnyTime(row(1, 'A', null, { stats: {} }) && row(1, 'A', 5)),
        true
    );
    assert.strictEqual(
        s.hasAnyTime({
            app: app(1, 'A'),
            stats: stats({ completeSeconds: hours(3) }),
        }),
        true
    );
});

// ------------------------------------------------------------------ sort

const mixed = [
    row(1, 'Bravo', 30),
    row(2, 'Alpha', 5),
    row(3, 'Charlie', null), // unmatched
    row(4, 'Delta', 12),
];

check('ascending puts the shortest first', () => {
    const out = s.sortRows(mixed, filters({ direction: 'asc' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Delta', 'Bravo', 'Charlie']
    );
});

/*
  The important one. If unknown sorted as 0, "shortest first" would lead with
  Charlie -- a game whose length nobody knows.
*/
check('ascending does NOT lead with an unmatched game', () => {
    const out = s.sortRows(mixed, filters({ direction: 'asc' }));
    assert.notStrictEqual(out[0].app.title, 'Charlie');
    assert.strictEqual(out[out.length - 1].app.title, 'Charlie');
});

check('descending puts the longest first and still trails unmatched', () => {
    const out = s.sortRows(mixed, filters({ direction: 'desc' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Bravo', 'Delta', 'Alpha', 'Charlie']
    );
});

check('equal times break ties by title, not render order', () => {
    const tied = [row(1, 'Zulu', 10), row(2, 'Alpha', 10), row(3, 'Mike', 10)];
    const out = s.sortRows(tied, filters());
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Mike', 'Zulu']
    );
});

check('sorting by name ignores times entirely', () => {
    const out = s.sortRows(mixed, filters({ sortKey: 'name' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Bravo', 'Charlie', 'Delta']
    );
});

check('sorting by name descending reverses', () => {
    const out = s.sortRows(
        mixed,
        filters({ sortKey: 'name', direction: 'desc' })
    );
    assert.strictEqual(out[0].app.title, 'Delta');
});

check('sort does not mutate its input', () => {
    const before = mixed.map((r) => r.app.title);
    s.sortRows(mixed, filters({ direction: 'desc' }));
    assert.deepStrictEqual(
        mixed.map((r) => r.app.title),
        before
    );
});

check('sorting an empty list is fine', () => {
    assert.deepStrictEqual(s.sortRows([], filters()), []);
});

// ---------------------------------------------------------------- filter

check('a search matches a case-insensitive substring', () => {
    const out = s.applyFilters(mixed, filters({ search: 'alp' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha']
    );
});

check('with-data drops unmatched games', () => {
    const out = s.applyFilters(mixed, filters({ data: 'with-data' }));
    assert.ok(!out.some((r) => r.app.title === 'Charlie'));
    assert.strictEqual(out.length, 3);
});

check('without-data keeps only unmatched games', () => {
    const out = s.applyFilters(mixed, filters({ data: 'without-data' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Charlie']
    );
});

check('a time range selects on the sort key', () => {
    const out = s.applyFilters(
        mixed,
        filters({ minHours: 10, maxHours: 20, sortKey: 'main' })
    );
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Delta']
    );
});

/*
  An unknown time is not "0 hours". Without this, every game the matcher failed
  on would be reported as being under five hours long.
*/
check('a bounded range excludes unmatched games', () => {
    const out = s.applyFilters(mixed, filters({ minHours: 0, maxHours: 5 }));
    assert.ok(
        !out.some((r) => r.app.title === 'Charlie'),
        'unmatched game leaked into a 0-5 hour range'
    );
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha']
    );
});

check('an unbounded range keeps unmatched games', () => {
    const out = s.applyFilters(mixed, filters());
    assert.strictEqual(out.length, 4);
});

check('installed-only filters on the app flag', () => {
    const rows = [
        row(1, 'Yes', 5),
        row(2, 'No', 5, { app: { installed: false } }),
    ];
    const out = s.applyFilters(rows, filters({ install: 'installed' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Yes']
    );
});

check('source filters split steam and shortcut entries', () => {
    const rows = [
        row(1, 'Steam', 5),
        row(2, 'Shortcut', 5, { app: { isShortcut: true } }),
    ];
    assert.deepStrictEqual(
        s.applyFilters(rows, filters({ source: 'steam' })).map((r) => r.app.title),
        ['Steam']
    );
    assert.deepStrictEqual(
        s
            .applyFilters(rows, filters({ source: 'shortcut' }))
            .map((r) => r.app.title),
        ['Shortcut']
    );
});

// ----------------------------------------------------------------- joined

check('buildRows attaches stats by appid and tolerates gaps', () => {
    const rows = s.buildRows([app(1, 'A'), app(2, 'B')], {
        '1': stats({ mainSeconds: hours(4) }),
    });
    assert.strictEqual(rows[0].stats.mainSeconds, hours(4));
    assert.strictEqual(rows[1].stats, null);
});

check('prepareRows filters before sorting', () => {
    const out = s.prepareRows(
        [app(1, 'Bravo'), app(2, 'Alpha'), app(3, 'Charlie')],
        {
            '1': stats({ mainSeconds: hours(30) }),
            '2': stats({ mainSeconds: hours(5) }),
        },
        filters({ data: 'with-data', direction: 'asc' })
    );
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Bravo']
    );
});

// ---------------------------------------------------------------- report

// -------------------------------------------------- collection filter

/*
  The point of this filter is a backlog estimate: restrict to one Steam
  collection, then sort by time. So it has to compose with the rest rather than
  replace them.
*/

const backlog = new Set([1, 3]);

check('a null member set leaves the list alone', () => {
    const out = s.applyFilters(mixed, filters(), null);
    assert.strictEqual(out.length, mixed.length);
});

check('only members of the collection survive', () => {
    const out = s.applyFilters(mixed, filters(), backlog);
    assert.deepStrictEqual(
        out.map((r) => r.app.appId).sort(),
        [1, 3]
    );
});

check('an empty collection yields nothing, rather than everything', () => {
    // Distinct from null: the user picked a collection that happens to be
    // empty, and silently showing the whole library would misreport it.
    const out = s.applyFilters(mixed, filters(), new Set());
    assert.strictEqual(out.length, 0);
});

check('the collection composes with the other filters', () => {
    const out = s.applyFilters(
        mixed,
        filters({ data: 'with-data' }),
        backlog
    );
    for (const r of out) {
        assert.ok(backlog.has(r.app.appId), `${r.app.appId} not in collection`);
        assert.ok(s.hasAnyTime(r), `${r.app.title} has no time`);
    }
});

check('an unknown collection id does not constrain anything', () => {
    // A collection can be deleted while the page is open; showing the whole
    // library beats showing an unexplained empty list.
    const collections = [{ id: 'a', name: 'A', appIds: [1] }];
    assert.strictEqual(s.collectionMembers(collections, 'gone'), null);
    assert.strictEqual(s.collectionMembers(collections, ''), null);
    assert.deepStrictEqual(
        [...(s.collectionMembers(collections, 'a') ?? [])],
        [1]
    );
});

// ------------------------------------------------------------- totals

check('each stat is summed only over the games that have it', () => {
    const rows = [
        row(1, 'A', 10, { stats: { completeSeconds: hours(20) } }),
        row(2, 'B', 5),
        row(3, 'C', null, { noStats: true }),
    ];
    const t = s.totalsFor(rows);
    assert.strictEqual(t.main.seconds, hours(15));
    assert.strictEqual(t.main.games, 2);
    // Only one game has a completionist time, so that total must say 1 and not
    // inherit the main-story denominator.
    assert.strictEqual(t.complete.seconds, hours(20));
    assert.strictEqual(t.complete.games, 1);
    assert.strictEqual(t.rows, 3);
    assert.strictEqual(t.withoutData, 1);
});

check('totals over an empty list are zero rather than NaN', () => {
    const t = s.totalsFor([]);
    assert.strictEqual(t.main.seconds, 0);
    assert.strictEqual(t.main.games, 0);
    assert.strictEqual(t.rows, 0);
    assert.strictEqual(t.withoutData, 0);
});

check('a game with no time is counted once, not per stat', () => {
    const t = s.totalsFor([row(1, 'A', null), row(2, 'B', null)]);
    assert.strictEqual(t.withoutData, 2);
});

check('total hours drop the decimal once they stop being precise', () => {
    assert.strictEqual(s.formatTotalHours(0), '0 h');
    assert.strictEqual(s.formatTotalHours(hours(1.25)), '1.3 h');
    assert.strictEqual(s.formatTotalHours(hours(47)), '47.0 h');
    // Past two days of play, hours alone stop being something anyone can
    // picture, so days are appended.
    assert.strictEqual(s.formatTotalHours(hours(48)), '48.0 h (2.0 d)');
    assert.strictEqual(s.formatTotalHours(hours(250)), '250 h (10.4 d)');
});

// ------------------------------------------------------------ game art

/*
  appStore is an undocumented SteamUI global whose art getters take the
  overview object rather than an appid. The contract is that anything
  unexpected costs the artwork and nothing else.
*/

function withAppStore(store, fn) {
    const had = Object.prototype.hasOwnProperty.call(globalThis, 'appStore');
    const previous = globalThis.appStore;
    globalThis.appStore = store;
    s.resetAppArtCache();
    try {
        return fn();
    } finally {
        if (had) globalThis.appStore = previous;
        else delete globalThis.appStore;
        s.resetAppArtCache();
    }
}

check('art comes back from the appStore getters', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: (id) => ({ id }),
            GetIconURLForApp: (app) => `icon-${app.id}`,
            GetCachedLandscapeImageURLForApp: (app) => `cached-${app.id}`,
            GetLandscapeImageURLForApp: (app) => `live-${app.id}`,
        },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.iconUrls, ['icon-7']);
    // Cached landscape leads: it is already on disk, so it needs neither the
    // network nor the store assets to have been fetched.
    assert.deepStrictEqual(got.capsuleUrls, ['cached-7', 'live-7']);
});

check('an empty string falls through to the next getter', () => {
    // Steam returns '' rather than null for art it does not have.
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCachedLandscapeImageURLForApp: () => '',
            GetLandscapeImageURLForApp: () => 'live',
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'live');
    assert.deepStrictEqual(got.iconUrls, []);
});

check('a throwing getter is skipped rather than fatal', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCachedLandscapeImageURLForApp: () => {
                throw new Error('moved in this client build');
            },
            GetLandscapeImageURLForApp: () => 'live',
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'live');
});

check('an array of custom art is accepted, newest first', () => {
    /*
      The GetCustom*URLs getters return an array where the others return a
      string. Treating only strings as answers is what made capsule art come
      back empty for every game with custom artwork.
    */
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCustomLandcapeImageURLs: () => ['newest', 'older'],
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'newest');
});

check('an empty array falls through rather than counting as art', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCustomLandcapeImageURLs: () => [],
            GetCachedLandscapeImageURLForApp: () => 'cached',
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'cached');
});

check('an array of blanks falls through too', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCustomLandcapeImageURLs: () => ['', '   ', null],
            GetLandscapeImageURLForApp: () => 'live',
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'live');
});

check('a vertical capsule is a last resort, not a first choice', () => {
    // Cropped hard in a wide slot, so it must never win over landscape art.
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCachedLandscapeImageURLForApp: () => 'landscape',
            GetVerticalCapsuleURLForApp: () => 'portrait',
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'landscape');
});

check('vertical art is used when there is no wide art at all', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetVerticalCapsuleURLForApp: () => 'portrait',
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.capsuleUrls[0], 'portrait');
});

check("a user's own art leads, ahead of Steam's official art", () => {
    /*
      The fix for non-Steam games showing nothing. Their official art getters
      answer -- with a URL that does not load -- and taking the first answer
      put that in front of the artwork the user had actually set.
    */
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCustomVerticalCapsuleURLs: () => ['mine'],
            GetCachedLandscapeImageURLForApp: () => 'official',
        },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.capsuleUrls, ['mine', 'official']);
});

check('every candidate is kept, so a dead URL can be walked past', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCachedLandscapeImageURLForApp: () => 'first',
            GetLandscapeImageURLForApp: () => 'second',
            GetVerticalCapsuleURLForApp: () => 'third',
        },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.capsuleUrls, ['first', 'second', 'third']);
});

check('the same cached file offered twice is listed once', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({}),
            GetCachedLandscapeImageURLForApp: () => 'same',
            GetLandscapeImageURLForApp: () => 'same',
        },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.capsuleUrls, ['same']);
});

check("a shortcut's base64 icon becomes a data URL", () => {
    // Shortcuts have no icon on Steam's CDN, so GetIconURLForApp is empty for
    // them and the icon arrives on the overview instead.
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({
                icon_data: 'QUJD',
                icon_data_format: 'jpg',
            }),
        },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.iconUrls, ['data:image/jpg;base64,QUJD']);
});

check('a shortcut icon with no stated format is assumed to be png', () => {
    const got = withAppStore(
        { GetAppOverviewByAppID: () => ({ icon_data: 'QUJD' }) },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.iconUrls, ['data:image/png;base64,QUJD']);
});

check('a real icon URL is preferred over the base64 fallback', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({ icon_data: 'QUJD' }),
            GetIconURLForApp: () => 'icon-url',
        },
        () => s.getAppArt(7)
    );
    assert.deepStrictEqual(got.iconUrls, [
        'icon-url',
        'data:image/png;base64,QUJD',
    ]);
});

check('a shortcut is asked for details before official art', () => {
    /*
      The order that matters for non-Steam games. They have no official art, so
      whatever the official getters answer with is a placeholder or worse --
      and appDetailsStore is where the client's own library reads a shortcut's
      custom capsule from. Asking the official getters first put their useless
      answers in front of the real artwork.
    */
    const got = withDetailsStore(
        {
            GetAppDetails: () => ({
                libraryAssets: { strCapsuleImage: 'real-custom-art' },
            }),
        },
        () =>
            withAppStore(
                {
                    GetAppOverviewByAppID: () => ({
                        BIsShortcut: () => true,
                    }),
                    GetCachedLandscapeImageURLForApp: () => 'placeholder',
                },
                () => s.getAppArt(7)
            )
    );
    assert.strictEqual(got.shortcut, true);
    assert.deepStrictEqual(got.capsuleUrls, [
        'real-custom-art',
        'placeholder',
    ]);
});

check('a Steam game still prefers its official art over details', () => {
    const got = withDetailsStore(
        {
            GetAppDetails: () => ({
                libraryAssets: { strCapsuleImage: 'from-details' },
            }),
        },
        () =>
            withAppStore(
                {
                    GetAppOverviewByAppID: () => ({
                        BIsShortcut: () => false,
                    }),
                    GetCachedLandscapeImageURLForApp: () => 'official',
                },
                () => s.getAppArt(7)
            )
    );
    assert.strictEqual(got.shortcut, false);
    assert.deepStrictEqual(got.capsuleUrls, ['official', 'from-details']);
});

check('BIsModOrShortcut is accepted where BIsShortcut is absent', () => {
    // Either predicate may be missing depending on the client build.
    const got = withAppStore(
        { GetAppOverviewByAppID: () => ({ BIsModOrShortcut: () => true }) },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.shortcut, true);
});

check('a throwing shortcut predicate is treated as a Steam game', () => {
    const got = withAppStore(
        {
            GetAppOverviewByAppID: () => ({
                BIsShortcut: () => {
                    throw new Error('nope');
                },
            }),
        },
        () => s.getAppArt(7)
    );
    assert.strictEqual(got.shortcut, false);
});

check('a missing or malformed appStore yields no art', () => {
    const none = { iconUrls: [], capsuleUrls: [], shortcut: false };
    assert.deepStrictEqual(withAppStore(undefined, () => s.getAppArt(7)), none);
    assert.deepStrictEqual(withAppStore({}, () => s.getAppArt(7)), none);
    assert.deepStrictEqual(
        withAppStore({ GetAppOverviewByAppID: () => null }, () =>
            s.getAppArt(7)
        ),
        none
    );
    assert.deepStrictEqual(
        withAppStore(
            {
                GetAppOverviewByAppID: () => {
                    throw new Error('nope');
                },
            },
            () => s.getAppArt(7)
        ),
        none
    );
});

function withDetailsStore(store, fn) {
    const had = Object.prototype.hasOwnProperty.call(
        globalThis,
        'appDetailsStore'
    );
    const previous = globalThis.appDetailsStore;
    globalThis.appDetailsStore = store;
    try {
        return fn();
    } finally {
        if (had) globalThis.appDetailsStore = previous;
        else delete globalThis.appDetailsStore;
    }
}

check('app details supply capsule art when the getters have none', () => {
    const got = withDetailsStore(
        {
            GetAppDetails: () => ({
                libraryAssets: { strCapsuleImage: 'from-details' },
            }),
        },
        () =>
            withAppStore(
                { GetAppOverviewByAppID: () => ({}) },
                () => s.getAppArt(7)
            )
    );
    assert.strictEqual(got.capsuleUrls[0], 'from-details');
});

check('the hero image stands in when there is no capsule in details', () => {
    const got = withDetailsStore(
        {
            GetAppDetails: () => ({
                libraryAssets: { strHeroImage: 'hero' },
            }),
        },
        () =>
            withAppStore(
                { GetAppOverviewByAppID: () => ({}) },
                () => s.getAppArt(7)
            )
    );
    assert.strictEqual(got.capsuleUrls[0], 'hero');
});

check('details are never preferred over the landscape getters', () => {
    const got = withDetailsStore(
        {
            GetAppDetails: () => ({
                libraryAssets: { strCapsuleImage: 'from-details' },
            }),
        },
        () =>
            withAppStore(
                {
                    GetAppOverviewByAppID: () => ({}),
                    GetCachedLandscapeImageURLForApp: () => 'cached',
                },
                () => s.getAppArt(7)
            )
    );
    assert.strictEqual(got.capsuleUrls[0], 'cached');
});

check('an unloaded or throwing details store is not fatal', () => {
    // Details are only populated once Steam has loaded them for the app, which
    // is not guaranteed for an arbitrary appid.
    for (const store of [
        undefined,
        {},
        { GetAppDetails: () => null },
        { GetAppDetails: () => ({ libraryAssets: null }) },
        {
            GetAppDetails: () => {
                throw new Error('not loaded');
            },
        },
    ]) {
        const got = withDetailsStore(store, () =>
            withAppStore(
                { GetAppOverviewByAppID: () => ({}) },
                () => s.getAppArt(7)
            )
        );
        assert.deepStrictEqual(got.capsuleUrls, []);
    }
});

check('an invalid appid is rejected without touching the store', () => {
    let called = false;
    withAppStore(
        {
            GetAppOverviewByAppID: () => {
                called = true;
                return {};
            },
        },
        () => {
            assert.deepStrictEqual(s.getAppArt(0), {
                iconUrls: [],
                capsuleUrls: [],
                shortcut: false,
            });
            assert.deepStrictEqual(s.getAppArt(NaN), {
                iconUrls: [],
                capsuleUrls: [],
                shortcut: false,
            });
        }
    );
    assert.strictEqual(called, false);
});

check('a resolved appid is only looked up once', () => {
    // The list re-renders on every keystroke and slider drag, so repeating
    // hundreds of undocumented lookups each time is worth avoiding.
    let calls = 0;
    withAppStore(
        {
            GetAppOverviewByAppID: () => {
                calls++;
                return {};
            },
            GetIconURLForApp: () => 'icon',
        },
        () => {
            s.getAppArt(7);
            s.getAppArt(7);
            s.getAppArt(7);
        }
    );
    assert.strictEqual(calls, 1);
});

check('the art slot has a width for every mode', () => {
    // The row reserves the slot whether or not art loads, so a list of mixed
    // games does not shift left and right as images arrive.
    for (const mode of ['icon', 'capsule']) {
        assert.ok(s.ROW_ART_SIZE[mode].width > 0, mode);
        assert.ok(s.ROW_ART_SIZE[mode].height > 0, mode);
    }
    assert.strictEqual(s.ROW_ART_SIZE.none.width, 0);
    assert.ok(s.ROW_ART_SIZE[s.DEFAULT_LIBRARY_VIEW.rowArt]);
});

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('librarysort: all checks passed');
