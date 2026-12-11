/*
  Checks correction parsing and the backfill's first-run guard.

      npx rollup -c test/corrections.config.mjs
      node test/corrections.cjs
*/

const assert = require('assert');
const c = require('./build/corrections.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

// ------------------------------------------------------------ hours input

check('a whole number of hours converts', () => {
    assert.strictEqual(c.hoursToSeconds('12'), 43200);
});
check('a decimal converts and rounds', () => {
    assert.strictEqual(c.hoursToSeconds('12.5'), 45000);
});
check('surrounding whitespace is tolerated', () => {
    assert.strictEqual(c.hoursToSeconds('  8 '), 28800);
});
check('blank means not given, not zero hours', () => {
    assert.strictEqual(c.hoursToSeconds(''), 0);
    assert.strictEqual(c.hoursToSeconds('   '), 0);
});
check('nonsense is rejected rather than becoming NaN', () => {
    assert.strictEqual(c.hoursToSeconds('soon'), 0);
    assert.strictEqual(c.hoursToSeconds(undefined), 0);
    assert.strictEqual(c.hoursToSeconds(null), 0);
});
check('a negative time is rejected', () => {
    assert.strictEqual(c.hoursToSeconds('-5'), 0);
});

// -------------------------------------------------------------- game ids

check('a bare id is accepted', () => {
    assert.strictEqual(c.parseGameId('12345'), 12345);
});
check('a full page address is accepted', () => {
    assert.strictEqual(
        c.parseGameId('https://howlongtobeat.com/game/68151'),
        68151
    );
});
check('an address with query or fragment still works', () => {
    assert.strictEqual(
        c.parseGameId('https://howlongtobeat.com/game/68151#comments'),
        68151
    );
});
check('a protocol-less address works', () => {
    assert.strictEqual(c.parseGameId('howlongtobeat.com/game/7'), 7);
});
check('an unrelated url is rejected', () => {
    assert.strictEqual(c.parseGameId('https://store.steampowered.com/app/620'), null);
});
check('a non-numeric string is rejected', () => {
    assert.strictEqual(c.parseGameId('portal 2'), null);
});
check('blank and nullish are rejected', () => {
    assert.strictEqual(c.parseGameId(''), null);
    assert.strictEqual(c.parseGameId(undefined), null);
});
check('zero is rejected, since it is not a real id', () => {
    assert.strictEqual(c.parseGameId('0'), null);
});

// --------------------------------------------------------- first-run guard

const app = (appId) => ({ appId });

/*
  The guard that keeps a fresh install from firing one request per game. A null
  snapshot means "never looked", which must yield nothing -- not "everything is
  new".
*/
check('a never-looked snapshot yields nothing', () => {
    assert.deepStrictEqual(
        c.selectNewApps([app(1), app(2), app(3)], null),
        []
    );
});
check('an empty snapshot does treat everything as new', () => {
    assert.deepStrictEqual(
        c.selectNewApps([app(1), app(2)], []).map((a) => a.appId),
        [1, 2]
    );
});
check('only genuinely new appids are returned', () => {
    assert.deepStrictEqual(
        c.selectNewApps([app(1), app(2), app(3)], [1, 3]).map((a) => a.appId),
        [2]
    );
});
check('a shrinking library yields nothing new', () => {
    assert.deepStrictEqual(c.selectNewApps([app(1)], [1, 2, 3]), []);
});
check('an unchanged library yields nothing new', () => {
    assert.deepStrictEqual(c.selectNewApps([app(1), app(2)], [1, 2]), []);
});

// ------------------------------------------------ settled library check

/*
  The bug this guards: collectionStore fills asynchronously after Steam starts,
  so an early read returns a fraction of the library. Snapshotting that
  fraction made every remaining game look newly added on the next tick, which
  fired a request per game at every startup -- enough sustained traffic to
  leave SteamUI unresponsive, and it repeated on each launch.
*/
check('a first reading is never settled, however large', () => {
    assert.strictEqual(c.isLibrarySettled(500, null), false);
});
check('a reading that disagrees with the last is not settled', () => {
    assert.strictEqual(c.isLibrarySettled(500, 10), false);
    assert.strictEqual(c.isLibrarySettled(10, 500), false);
});
check('two consecutive equal readings are settled', () => {
    assert.strictEqual(c.isLibrarySettled(500, 500), true);
});
check('an empty library is never settled, even twice over', () => {
    assert.strictEqual(c.isLibrarySettled(0, 0), false);
});

// ------------------------------------------- distrusting bad verdicts

/*
  Recovery from the episode that made these necessary. Builds between the Decky
  port and the endpoint fix asked a retired HLTB endpoint for every game, got an
  HTML page, and stored "HLTB has no entry for this" for the whole library.
  Because that verdict was treated as settled, the fetch button then had nothing
  to do and returned instantly, with no way back short of clearing the cache.
*/

const stored = (over = {}) => ({
    mainStat: '--',
    mainPlusStat: '--',
    completeStat: '--',
    allStylesStat: '--',
    lastUpdatedAt: new Date('2026-12-11T00:00:00Z'),
    showStats: true,
    schema: 2,
    ...over,
});

check('a timeless no-results row from an older schema is distrusted', () => {
    const row = c.hydrateStats(stored({ outcome: 'no-results' }));
    assert.strictEqual(row.outcome, undefined, 'verdict should be cleared');
    // Dated to the epoch so the staleness clock treats it as never checked;
    // clearing the verdict alone would leave it waiting out a 30-day TTL.
    assert.strictEqual(row.lastUpdatedAt.getTime(), 0);
    assert.strictEqual(row.schema, c.STATS_SCHEMA);
});

check('a below-threshold row with no times is distrusted too', () => {
    const row = c.hydrateStats(stored({ outcome: 'below-threshold' }));
    assert.strictEqual(row.outcome, undefined);
    assert.strictEqual(row.lastUpdatedAt.getTime(), 0);
});

check('a row carrying real times keeps its verdict and its date', () => {
    const when = new Date('2026-12-11T00:00:00Z');
    const row = c.hydrateStats(
        stored({
            mainStat: '12.5',
            mainSeconds: 45000,
            outcome: 'matched',
            lastUpdatedAt: when,
        })
    );
    assert.strictEqual(row.outcome, 'matched');
    assert.strictEqual(row.lastUpdatedAt.getTime(), when.getTime());
});

check('the user marking a game absent survives the upgrade', () => {
    // Their decision, not a failed lookup, so it must not be thrown away.
    const row = c.hydrateStats(stored({ outcome: 'manual-none' }));
    assert.strictEqual(row.outcome, 'manual-none');
});

check('an already-current row is passed through untouched', () => {
    const when = new Date('2026-12-11T00:00:00Z');
    const row = c.hydrateStats(
        stored({
            schema: c.STATS_SCHEMA,
            outcome: 'no-results',
            lastUpdatedAt: when,
        })
    );
    assert.strictEqual(row.outcome, 'no-results');
    assert.strictEqual(row.lastUpdatedAt.getTime(), when.getTime());
});

// ------------------------------------------------ reading collections

/*
  collectionStore is an undocumented SteamUI global, so the contract here is
  that a shape we did not expect costs the collection filter and nothing else.
*/

function withStore(store, fn) {
    const had = Object.prototype.hasOwnProperty.call(
        globalThis,
        'collectionStore'
    );
    const previous = globalThis.collectionStore;
    globalThis.collectionStore = store;
    try {
        return fn();
    } finally {
        if (had) globalThis.collectionStore = previous;
        else delete globalThis.collectionStore;
    }
}

const overview = (appid) => ({ appid, display_name: `Game ${appid}` });

check('collections are read with their appids, sorted by name', () => {
    const got = withStore(
        {
            userCollections: [
                { id: 'z', displayName: 'Zelda-likes', allApps: [overview(2)] },
                {
                    id: 'b',
                    displayName: 'Backlog',
                    allApps: [overview(1), overview(3)],
                },
            ],
        },
        () => c.getCollections()
    );
    assert.deepStrictEqual(
        got.map((x) => x.name),
        ['Backlog', 'Zelda-likes']
    );
    assert.deepStrictEqual(got[0].appIds, [1, 3]);
});

check('visibleApps wins over allApps', () => {
    // A game the user hid from a collection should not reappear just because
    // this plugin is the one doing the reading.
    const got = withStore(
        {
            userCollections: [
                {
                    id: 'b',
                    displayName: 'Backlog',
                    allApps: [overview(1), overview(2)],
                    visibleApps: [overview(1)],
                },
            ],
        },
        () => c.getCollections()
    );
    assert.deepStrictEqual(got[0].appIds, [1]);
});

check('a missing or malformed store yields no collections', () => {
    assert.deepStrictEqual(withStore(undefined, () => c.getCollections()), []);
    assert.deepStrictEqual(withStore({}, () => c.getCollections()), []);
    assert.deepStrictEqual(
        withStore({ userCollections: 'nope' }, () => c.getCollections()),
        []
    );
});

check('collections without an id, a name or any apps are skipped', () => {
    const got = withStore(
        {
            userCollections: [
                { displayName: 'No id', allApps: [overview(1)] },
                { id: 'x', displayName: '   ', allApps: [overview(1)] },
                { id: 'y', displayName: 'Empty', allApps: [] },
                { id: 'ok', displayName: 'Keep', allApps: [overview(9)] },
            ],
        },
        () => c.getCollections()
    );
    assert.deepStrictEqual(
        got.map((x) => x.id),
        ['ok']
    );
});

check('duplicate and invalid appids are dropped', () => {
    const got = withStore(
        {
            userCollections: [
                {
                    id: 'b',
                    displayName: 'Backlog',
                    allApps: [
                        overview(5),
                        overview(5),
                        { appid: 0 },
                        { appid: 'nope' },
                        overview(6),
                    ],
                },
            ],
        },
        () => c.getCollections()
    );
    assert.deepStrictEqual(got[0].appIds, [5, 6]);
});

// ------------------------------------------------- cache change events

/*
  The channel that makes a settings change visible without reloading the game
  page. The stats block and the Quick Access panel are separate React trees, so
  this emitter is the only thing connecting a write in one to a re-read in the
  other.
*/

check('a subscriber hears the key that changed', () => {
    c.resetCacheListeners();
    const heard = [];
    const off = c.subscribeToCache((key) => heard.push(key));
    c.notifyCacheChange('hltb-style');
    c.notifyCacheChange('hltb-appearance');
    off();
    c.notifyCacheChange('hltb-style');
    assert.deepStrictEqual(heard, ['hltb-style', 'hltb-appearance']);
});

check('unsubscribing actually detaches', () => {
    c.resetCacheListeners();
    const off = c.subscribeToCache(() => {});
    assert.strictEqual(c.cacheListenerCount(), 1);
    off();
    assert.strictEqual(c.cacheListenerCount(), 0);
    // Called twice by a double cleanup, which React can do; must not throw or
    // remove somebody else's listener.
    off();
    assert.strictEqual(c.cacheListenerCount(), 0);
});

check('a throwing subscriber does not stop the others', () => {
    c.resetCacheListeners();
    const heard = [];
    c.subscribeToCache(() => {
        throw new Error('broken subscriber');
    });
    c.subscribeToCache((key) => heard.push(key));
    assert.doesNotThrow(() => c.notifyCacheChange('hltb-style'));
    assert.deepStrictEqual(heard, ['hltb-style']);
});

check('a subscriber that unsubscribes itself mid-notify is safe', () => {
    // A React effect cleanup can run in response to a state update caused by
    // the notification, which mutates the set while it is being iterated.
    c.resetCacheListeners();
    const heard = [];
    const off = c.subscribeToCache((key) => {
        heard.push(key);
        off();
    });
    c.subscribeToCache((key) => heard.push(`second:${key}`));
    assert.doesNotThrow(() => c.notifyCacheChange('hltb-style'));
    assert.deepStrictEqual(heard, ['hltb-style', 'second:hltb-style']);
    assert.strictEqual(c.cacheListenerCount(), 1);
    c.resetCacheListeners();
});

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('corrections: all checks passed');
