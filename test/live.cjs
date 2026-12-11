/*
  Runs real lookups against howlongtobeat.com through the actual client code.

      npm run test:live

  Deliberately NOT part of `npm test`. It needs the network, it depends on a
  third party staying up, and it costs that third party real requests -- none of
  which belong in a suite that runs on every commit.

  It exists because the failure it guards against is invisible to every other
  check here. HLTB moved its search endpoint and put a token handshake in front
  of it; the retired path still answers 200, with an HTML page, so a client that
  trusts the status code reports "no results" for every game in a library and
  looks like a matching bug. Unit tests with canned fixtures cannot see that,
  and the load harness does not touch the network on purpose. The only thing
  that catches it is asking the real site for a game whose answer we know.

  A failure here means one of:
    - the endpoint or the handshake has changed again (check the chunks: the
      site's own search component is where SEARCH_URL came from)
    - the client is being challenged or rate limited
    - there is no network
  The reported detail distinguishes them.
*/

const assert = require('assert');
const client = require('./build/hltbclient.cjs');

/*
  Titles with a known shape rather than known exact times: HLTB's numbers move
  as submissions come in, so asserting on them would make this fail for a
  reason that is nobody's fault. What must hold is that the right game comes
  back and carries a plausible main-story time.
*/
const CASES = [
    { title: 'Portal', appId: 400, expect: 'Portal', minHours: 2, maxHours: 6 },
    {
        title: 'Hollow Knight',
        appId: 367520,
        expect: 'Hollow Knight',
        minHours: 15,
        maxHours: 45,
    },
    {
        // The sequel-number penalty is the matcher's most fragile rule, and the
        // one most likely to be quietly broken by a change in candidate order.
        title: 'Portal 2',
        appId: 620,
        expect: 'Portal 2',
        minHours: 5,
        maxHours: 15,
    },
];

const failures = [];
const HOUR = 3600;

async function main() {
    for (const testCase of CASES) {
        let result;
        try {
            result = await client.lookupGame(
                fetch,
                testCase.title,
                testCase.appId
            );
        } catch (error) {
            failures.push(`${testCase.title}: threw ${error.message}`);
            continue;
        }

        if (result.outcome === 'unreachable') {
            failures.push(
                `${testCase.title}: could not reach HLTB (${result.detail})`
            );
            continue;
        }
        if (result.outcome !== 'matched' || !result.game) {
            failures.push(
                `${testCase.title}: outcome was ${result.outcome}, expected a match`
            );
            continue;
        }

        const game = result.game;
        const hours = game.comp_main / HOUR;
        console.log(
            `  ${testCase.title} -> ${JSON.stringify(game.game_name)} ` +
                `id=${game.game_id} main=${hours.toFixed(1)}h ` +
                `confidence=${(result.confidence ?? 0).toFixed(2)} ` +
                `via ${result.source}`
        );

        try {
            assert.strictEqual(
                game.game_name,
                testCase.expect,
                `matched ${JSON.stringify(game.game_name)}`
            );
            assert.ok(
                hours >= testCase.minHours && hours <= testCase.maxHours,
                `main story ${hours.toFixed(1)}h outside ` +
                    `${testCase.minHours}-${testCase.maxHours}h`
            );
        } catch (error) {
            failures.push(`${testCase.title}: ${error.message}`);
        }
    }

    // The token is fetched once and reused; prove a forced refresh also works,
    // since that is the path a 403 takes and it is otherwise never exercised.
    client.resetSearchToken();
    const afterReset = await client.lookupGame(fetch, 'Celeste', 504230);
    if (afterReset.outcome === 'unreachable') {
        failures.push(`after token reset: ${afterReset.detail}`);
    } else {
        console.log(`  token refresh -> ${afterReset.outcome}`);
    }

    if (failures.length) {
        console.log(`\nFAIL: ${failures.length} problem(s)\n`);
        for (const failure of failures) console.log(`  - ${failure}`);
        process.exit(1);
    }
    console.log('live: all checks passed');
}

void main();
