/*
  Loads the real built bundle the way decky-loader does, to catch failures that
  only happen at plugin load.

      npm run build && npm run test:load

  Why this exists: the unit suites cover pure logic, but the failures that take
  Steam down happen while the bundle is being evaluated and while definePlugin
  runs -- before any of that logic is reached. Every one of this fork's load
  failures so far has been in that window, and each cost a round trip to a
  physical Deck to discover.

  It got considerably more useful with the move to @decky/api and @decky/ui.
  Those are external globals now rather than bundled code, so there is no
  library bootstrapping itself off Steam's webpack registry inside the bundle --
  which is exactly where this harness used to run aground. What it now covers:

    - the bundle evaluates as an ES module with only the globals the loader
      publishes, under a timeout, so a module-scope throw or hang is caught
    - definePlugin runs and returns a plugin with the shape the modern loader
      reads (name, icon, content, titleView)
    - the routes and the app-page patch are registered
    - the Quick Access content and the library page both render
    - nothing touched the network on the way

  It still cannot prove the plugin is safe in a real client: Steam's React, its
  module registry and its real component library are all absent. It proves that
  nothing fails for a reason that does not depend on them.
*/

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeSandbox, React } = require('./stubs.cjs');

const BUNDLE = path.join(__dirname, '..', 'dist', 'index.js');
if (!fs.existsSync(BUNDLE)) {
    console.log('FAIL: dist/index.js missing. Run npm run build first.');
    process.exit(1);
}

const failures = [];
const notes = [];
const trace = (error) =>
    error && error.stack
        ? error.stack.split('\n').slice(0, 6).join('\n      ')
        : String(error);

// --------------------------------------------------------------- evaluate

/*
  @decky/rollup emits a real ES module, which vm.runInContext cannot evaluate
  as a script. Rather than require --experimental-vm-modules for the whole
  suite, the single trailing export is rewritten into an assignment. The bundle
  has no import statements at all -- every external is mapped to a global -- so
  this is the only line that makes it a module, and the rest is evaluated
  byte-for-byte as shipped. Asserted rather than assumed, so a future change to
  the output format fails loudly here instead of silently testing nothing.
*/
const source = fs.readFileSync(BUNDLE, 'utf8');
const EXPORT_RE = /^export \{ (\w+) as default \};$/m;
const exportMatch = source.match(EXPORT_RE);
if (/^\s*import[\s{*]/m.test(source)) {
    failures.push(
        'the bundle has import statements; it can no longer be evaluated as a script'
    );
}
if (!exportMatch) {
    failures.push(
        'could not find the default export in the bundle; the output format changed'
    );
}

let factory;
const { sandbox, record } = makeSandbox();
if (exportMatch && !failures.length) {
    const script = source.replace(EXPORT_RE, 'globalThis.__pluginFactory = $1;');
    const startedAt = Date.now();
    try {
        vm.createContext(sandbox);
        // The timeout is the point: a module-scope infinite loop is exactly the
        // kind of failure that presents as Steam hanging rather than erroring.
        vm.runInContext(script, sandbox, {
            filename: 'dist/index.js',
            timeout: 15000,
        });
        factory = sandbox.__pluginFactory;
    } catch (error) {
        failures.push(`module scope threw: ${trace(error)}`);
    }
    notes.push(`module evaluation took ${Date.now() - startedAt}ms`);
}

// ------------------------------------------------------------ definePlugin

let instance;
if (typeof factory === 'function') {
    try {
        // The modern loader calls the factory with no arguments.
        instance = factory();
    } catch (error) {
        failures.push(`definePlugin threw: ${trace(error)}`);
    }
} else if (!failures.length) {
    failures.push(`bundle did not evaluate to a function (got ${typeof factory})`);
}

// ------------------------------------------------------------- plugin shape

if (instance) {
    /*
      Checked against Decky's own Plugin interface. `name` is the field the
      modern loader reads; the legacy `title` it replaced is gone, and a plugin
      that only sets the old one loads but shows no heading -- a failure that
      looks cosmetic and is easy to ship by accident.
    */
    if (typeof instance.name !== 'string' || !instance.name) {
        failures.push('the plugin returned no `name`, which the loader requires');
    }
    if (!instance.icon) failures.push('the plugin returned no `icon`');
    if (!instance.content) failures.push('the plugin returned no `content`');
    if ('title' in instance) {
        failures.push(
            'the plugin still returns the legacy `title` key; the loader reads `name`/`titleView`'
        );
    }
    notes.push(`plugin name: ${JSON.stringify(instance.name)}`);
    notes.push(`routes registered: ${record.routes.map((r) => r.path).join(', ') || 'none'}`);
    notes.push(`app-page patches: ${record.patches.length}`);

    if (!record.routes.some((r) => r.path.includes('library'))) {
        failures.push('the library route was not registered');
    }
    if (!record.patches.some((p) => p.path.includes('/library/app/'))) {
        failures.push('the app page was not patched, so the stats panel cannot appear');
    }
}

// ----------------------------------------------------------------- render

/*
  Rendering is where a bad hook order, a missing DFL component or a throw inside
  a component surfaces. renderToStaticMarkup is enough: it runs the component
  bodies and their initial state, which is all that happens before the panel is
  on screen.
*/
function renderOnce(label, element) {
    let renderToStaticMarkup;
    try {
        ({ renderToStaticMarkup } = require('react-dom/server'));
    } catch {
        notes.push(`${label}: skipped, react-dom is not installed`);
        return null;
    }
    try {
        const html = renderToStaticMarkup(element);
        notes.push(`${label}: rendered ${html.length} chars`);
        return html;
    } catch (error) {
        failures.push(`${label} threw while rendering: ${trace(error)}`);
        return null;
    }
}

if (instance && instance.content) {
    renderOnce('quick access content', instance.content);
}
const libraryRoute = record.routes.find((r) => r.path.includes('library'));
if (libraryRoute && typeof libraryRoute.component === 'function') {
    const html = renderOnce(
        'library page',
        React.createElement(libraryRoute.component)
    );

    /*
      The library page is a full-screen route, and nothing above it creates a
      scroll container -- PanelSection accepts no style or className and
      assumes one already exists. Without the wrapper the page is stuck on its
      first screen on a device, with the totals unreachable, and that is
      invisible to a render that merely does not throw. So assert the container
      is actually there.
    */
    if (html !== null) {
        if (!/overflow-y:\s*scroll/.test(html)) {
            failures.push(
                'the library page has no scroll container; it will be stuck on its first screen'
            );
        }
        if (!html.includes('stub-scroll-panel')) {
            failures.push(
                "the library page did not apply Steam's scroll classes, so gamepad focus will not follow the view"
            );
        }
    }
}

// --------------------------------------------------------------- teardown

if (instance && typeof instance.onDismount === 'function') {
    try {
        instance.onDismount();
    } catch (error) {
        failures.push(`onDismount threw: ${trace(error)}`);
    }
    if (record.routes.length) {
        failures.push(
            `onDismount left ${record.routes.length} route(s) registered: ${record.routes
                .map((r) => r.path)
                .join(', ')}`
        );
    }
}

// ----------------------------------------------------------------- network

if (record.fetched.length) {
    failures.push(
        `${record.fetched.length} network request(s) during load, starting with ${record.fetched[0]}`
    );
}

// ------------------------------------------------------------------ report

for (const note of notes) console.log(`  note: ${note}`);
/*
  Warnings are reported but do not fail the run. The context-menu search is
  expected to come up empty here -- findModuleChild is stubbed to find nothing
  on purpose -- and the plugin warning about it rather than throwing is the
  behaviour under test.
*/
for (const warning of record.warnings) console.log(`  warn: ${warning}`);
for (const error of record.errors) console.log(`  console.error: ${error}`);

if (failures.length) {
    console.log(`\nFAIL: ${failures.length} problem(s) at load\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('loadharness: all checks passed');
