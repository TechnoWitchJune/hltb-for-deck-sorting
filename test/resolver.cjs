/*
  Checks the cache-lifecycle rules behind library sorting.

      npx rollup -c test/resolver.config.mjs
      node test/resolver.cjs

  These encode two decisions that are easy to get wrong and expensive when they
  are: a bulk-filled library must not re-fetch itself on the interactive
  twelve-hour clock, and a game HLTB genuinely does not list must stop being
  asked about.
*/

const assert = require('assert');
const r = require('./build/resolver.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

const NOW = new Date('2026-01-10T12:00:00Z');
const hoursAgo = (h) => new Date(NOW.getTime() - h * 60 * 60 * 1000);

const row = (over = {}) => ({
    mainStat: '10.0',
    mainPlusStat: '--',
    completeStat: '--',
    allStylesStat: '--',
    lastUpdatedAt: hoursAgo(1),
    showStats: true,
    ...over,
});

// ------------------------------------------------------------------- TTL

check('a fresh interactive row is not stale', () => {
    assert.strictEqual(r.isStale(row({ lastUpdatedAt: hoursAgo(1) }), NOW), false);
});
check('an interactive row older than 12h is stale', () => {
    assert.strictEqual(r.isStale(row({ lastUpdatedAt: hoursAgo(13) }), NOW), true);
});

/*
  The regression this exists for. Backfilled rows previously shared the
  twelve-hour clock, so a 500-game library re-fetched itself twice a day --
  a thousand requests a day to a volunteer-run site for times that barely move.
*/
check('a backfilled row is NOT stale at 13 hours', () => {
    assert.strictEqual(
        r.isStale(row({ lastUpdatedAt: hoursAgo(13), fromBackfill: true }), NOW),
        false
    );
});
check('a backfilled row is still fresh at 29 days', () => {
    assert.strictEqual(
        r.isStale(
            row({ lastUpdatedAt: hoursAgo(24 * 29), fromBackfill: true }),
            NOW
        ),
        false
    );
});
check('a backfilled row does eventually expire', () => {
    assert.strictEqual(
        r.isStale(
            row({ lastUpdatedAt: hoursAgo(24 * 31), fromBackfill: true }),
            NOW
        ),
        true
    );
});
check('a string date does not throw', () => {
    assert.strictEqual(
        r.isStale(row({ lastUpdatedAt: hoursAgo(1).toISOString() }), NOW),
        false
    );
});
check('a missing date counts as stale rather than crashing', () => {
    assert.strictEqual(r.isStale(row({ lastUpdatedAt: undefined }), NOW), true);
});

// ----------------------------------------------------------------- retry

check('an uncached game is worth fetching', () => {
    assert.strictEqual(r.shouldRetry(null), true);
    assert.strictEqual(r.shouldRetry(undefined), true);
});
check('a game HLTB had no entry for is retried on the clock, not never', () => {
    /*
      Deliberately the opposite of what this asserted before. Making
      'no-results' permanent meant one bad pass -- a retired endpoint answering
      every lookup with an HTML page -- could put an entire library beyond the
      reach of the fetch button, with no way back short of clearing the cache.
      The staleness clock is the right governor: HLTB gains entries over time,
      so "no entry" is an observation with a date on it rather than a fact.
    */
    assert.strictEqual(r.shouldRetry(row({ outcome: 'no-results' })), true);
});
check('only the user marking a game absent is permanent', () => {
    // A decision rather than an observation, so it is the one verdict that
    // never expires.
    assert.strictEqual(r.shouldRetry(row({ outcome: 'manual-none' })), false);
});
check('a near-miss IS retried, since the matcher may improve', () => {
    assert.strictEqual(r.shouldRetry(row({ outcome: 'below-threshold' })), true);
});
check('a matched row is retried only on the staleness clock', () => {
    assert.strictEqual(r.shouldRetry(row({ outcome: 'matched' })), true);
});

// --------------------------------------------------------- override keys

check('a correction is keyed by appid and by normalized name', () => {
    assert.deepStrictEqual(r.overrideKeys(620, 'Portal 2'), [
        '620',
        'name:portal 2',
    ]);
});
check('the name key normalizes punctuation and case', () => {
    assert.deepStrictEqual(r.overrideKeys(1, "Mirror's Edge"), [
        '1',
        'name:mirrors edge',
    ]);
});
check('a nameless entry still has an appid key', () => {
    assert.deepStrictEqual(r.overrideKeys(7, '   '), ['7']);
});

// ------------------------------------------------- never destroy data

/*
  The rule these encode cost a user their whole library's cached times. A
  backfill over several hundred games is several hundred chances for the site
  to be unreachable, and every failed lookup used to overwrite a good cached
  row with zeros -- leaving a result indistinguishable from HLTB genuinely
  having no entry for anything.
*/

const timed = (over = {}) =>
    row({ mainSeconds: 36000, outcome: 'matched', ...over });
const empty = (over = {}) =>
    row({
        mainStat: '--',
        mainSeconds: 0,
        mainPlusSeconds: 0,
        completeSeconds: 0,
        allStylesSeconds: 0,
        ...over,
    });

check('hasTimes sees a row with any one time', () => {
    assert.strictEqual(r.hasTimes(timed()), true);
    assert.strictEqual(r.hasTimes(empty({ allStylesSeconds: 1 })), true);
});
check('hasTimes rejects an all-zero row and a missing one', () => {
    assert.strictEqual(r.hasTimes(empty()), false);
    assert.strictEqual(r.hasTimes(null), false);
    assert.strictEqual(r.hasTimes(undefined), false);
});

check('an unreachable result never replaces anything', () => {
    const unreachable = empty({ outcome: 'unreachable' });
    assert.strictEqual(r.mayReplace(unreachable, timed()), false);
    assert.strictEqual(r.mayReplace(unreachable, empty()), false);
    assert.strictEqual(r.mayReplace(unreachable, null), false);
});

check('an empty result does not overwrite stored times', () => {
    assert.strictEqual(
        r.mayReplace(empty({ outcome: 'no-results' }), timed()),
        false
    );
    assert.strictEqual(
        r.mayReplace(empty({ outcome: 'below-threshold' }), timed()),
        false
    );
});

check('an empty result may be stored when there is nothing to lose', () => {
    assert.strictEqual(
        r.mayReplace(empty({ outcome: 'no-results' }), null),
        true
    );
    assert.strictEqual(
        r.mayReplace(empty({ outcome: 'no-results' }), empty()),
        true
    );
});

check('a result with times always replaces', () => {
    assert.strictEqual(r.mayReplace(timed(), timed()), true);
    assert.strictEqual(r.mayReplace(timed(), null), true);
});

check('the user marking a game absent beats stored times', () => {
    // Explicitly chosen by the user, so it is data rather than an absence.
    assert.strictEqual(
        r.mayReplace(empty({ outcome: 'manual-none' }), timed()),
        true
    );
});

check('an unreachable row is retried rather than treated as settled', () => {
    assert.strictEqual(r.shouldRetry(empty({ outcome: 'unreachable' })), true);
});

// ---------------------------------------------------------------- report

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('resolver: all checks passed');
