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

    /*
      The stats block's stylesheet belongs to the document, not to the panel.
      Rendered as a <style> inside the panel it left the document every time the
      panel was unspliced from Steam's page and re-entered on the next render,
      which invalidates style document-wide -- on the frames Steam animates a
      game launch, which is what flickered. Asserted here because "installed at
      load" is a load-time claim, and because a sheet that is silently never
      installed renders every layout unstyled.
    */
    const sheets = sandbox.document.head.children.filter(
        (element) => element.tagName === 'STYLE'
    );
    if (sheets.length !== 1) {
        failures.push(
            `expected exactly one stylesheet installed at load, found ${sheets.length}`
        );
    } else if (!sheets[0].textContent.includes('.hltb-info')) {
        failures.push('the installed stylesheet does not contain the panel rules');
    } else {
        /*
          transform and opacity are what earn a box its own compositing layer,
          and every rule in that sheet styles a box spliced into Steam's hero
          view -- where a layer under the full-screen overlay Steam animates on
          launch was a suspect for the flicker. Every offset in there has a
          static equivalent, so this is a line that can simply stay drawn.

          z-index is not on the list. The play-bar strip shares a band with
          Steam's own controls and has to paint above them, which nothing else
          expresses; removing it is what hid the strip in phase 19. What is
          checked instead is that no single rule carries both, since a stacking
          context that is also a transformed box is the pairing that promotes a
          layer.

          Comments are stripped first: the sheet explains at length why these
          properties are not in it, and the explanation is not a violation.
        */
        const css = sheets[0].textContent.replace(/\/\*[\s\S]*?\*\//g, '');
        const transformed = (block) => /(^|[^-])\btransform\s*:/.test(block);
        const forbidden = css
            .split('}')
            .filter(
                (block) => transformed(block) || /\bopacity\s*:/.test(block)
            )
            .map((block) => block.split('{')[0].trim().replace(/\s+/g, ' '));
        if (forbidden.length) {
            failures.push(
                `the stylesheet uses transform or opacity inside Steam's hero view: ${forbidden.join(
                    '; '
                )}`
            );
        }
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

// ------------------------------------------------------------- app page patch

/*
  Drives the app-page patch against a synthetic copy of the shape it walks.

  This is the part of the plugin that runs inside Steam's own render, and every
  bug it has had has been one of three: it threw where React could not survive
  it, it silently left the panel out of the page for a render, or it handed React
  a new component type and got the whole hero view remounted. None of those are
  visible to a render that merely does not throw, and all three are checkable
  here -- against the built bundle, with no device involved.

  The tree below is Steam's, as far as this plugin reads it. It is a guess about
  a client build either way; what matters is that the plugin's behaviour on a
  tree it *does* recognise is pinned, and that a tree it does not recognise
  cannot take the page down.
*/
const spliceTarget = () => ({
    props: {
        childFocusDisabled: false,
        navRef: {},
        children: { props: { details: {}, overview: {}, bFastRender: false } },
    },
});

/**
 * One app page, rendered as many times as you like.
 *
 * What is stable here and what is fresh per render is the whole point, and it
 * matches the client: Steam's page *component* is one shared object for the
 * lifetime of the client, while the elements pointing at it and the array of
 * blocks below the artwork are rebuilt from scratch on every render. Getting
 * that backwards in this harness hides the exact defect it is here to catch --
 * a plugin that re-wraps the shared component every render gives React a new
 * type each time, and React answers by remounting the page.
 */
const makeAppPage = (patch, appId = 440, title = 'Team Fortress 2') => {
    let children = [];
    const pageType = {
        $$typeof: Symbol.for('react.memo'),
        type: () => ({
            props: {
                children: [
                    null,
                    { props: { children: { props: { children } } } },
                ],
            },
        }),
    };
    const routeProps = {
        renderFunc: () => ({
            props: {
                children: {
                    type: pageType,
                    props: { overview: { appid: appId, display_name: title } },
                },
            },
        }),
    };
    const props = { path: '/library/app/:appid', children: { props: routeProps } };
    return {
        render(nextChildren) {
            children = nextChildren;
            // The route patch runs once per render of the route, on the same
            // props object -- which is what makes patch stacking possible.
            patch(props);
            const ret1 = routeProps.renderFunc();
            const wrappedType = ret1.props.children.type;
            // React renders the element's type; this is that call.
            wrappedType.type();
            return { wrappedType, children: nextChildren };
        },
    };
};

const appPatch = record.patches.find((p) => p.path.includes('/library/app/'));
if (appPatch) {
    const patch = appPatch.fn;
    const panelOf = (children) =>
        children.find((c) => c?.props?.id === 'hltb-sorting');
    const page = makeAppPage(patch);

    // 1. The panel lands in a recognised tree, before the block it belongs in.
    const first = page.render([spliceTarget()]);
    if (!panelOf(first.children)) {
        failures.push('the stats panel was not spliced into a tree it recognises');
    } else if (first.children.indexOf(panelOf(first.children)) !== 0) {
        failures.push('the stats panel was spliced after the block it belongs before');
    }

    // 2. An unrecognised tree still gets the panel, rather than losing it for a
    //    render and remounting it on the next one. This is the launch case: the
    //    page's shape changes, and the panel must not blink.
    const unrecognised = page.render([{ props: { something: 'else' } }]);
    if (!panelOf(unrecognised.children)) {
        failures.push(
            'the stats panel was dropped from a tree the selectors did not match, so it will remount'
        );
    }

    // 3. The page component's type is the same object across renders. A new one
    //    each render means React unmounts the hero view and mounts a new one,
    //    every render -- full screen, including during a launch.
    const second = page.render([spliceTarget()]);
    if (!second.wrappedType) {
        failures.push('the page component was not wrapped at all');
    } else if (first.wrappedType !== second.wrappedType) {
        failures.push(
            'the page component was wrapped again on the second render; React will remount the whole page'
        );
    }

    // 4. The panel element itself is reused for the same game, so React has
    //    nothing to diff on a page that re-renders for small reasons.
    if (panelOf(first.children) !== panelOf(second.children)) {
        failures.push('a new panel element was built for a second render of the same game');
    }

    // 5. Shapes this plugin does not understand must not throw: these handlers
    //    run inside Steam's render, where a throw unwinds to an error boundary
    //    and takes the page with it.
    const hostile = [
        {},
        { path: '/library/app/:appid' },
        { path: '/library/app/:appid', children: {} },
        { path: '/library/app/:appid', children: { props: {} } },
        { path: '/library/app/:appid', children: { props: { renderFunc: null } } },
    ];
    for (const props of hostile) {
        try {
            patch(props);
        } catch (error) {
            failures.push(
                `the route patch threw on ${JSON.stringify(props)}: ${trace(error)}`
            );
        }
    }
    try {
        const broken = {
            path: '/library/app/:appid',
            children: { props: { renderFunc: () => ({ props: {} }) } },
        };
        patch(broken);
        broken.children.props.renderFunc();
    } catch (error) {
        failures.push(`the render patch threw on a page with no overview: ${trace(error)}`);
    }
    try {
        const noChildren = {
            path: '/library/app/:appid',
            children: {
                props: {
                    renderFunc: () => ({
                        props: {
                            children: {
                                type: { $$typeof: Symbol.for('react.memo'), type: () => ({ props: {} }) },
                                props: { overview: { appid: 7, display_name: 'x' } },
                            },
                        },
                    }),
                },
            },
        };
        patch(noChildren);
        const ret1 = noChildren.children.props.renderFunc();
        ret1.props.children.type.type();
    } catch (error) {
        failures.push(`the splice patch threw on a page with no block row: ${trace(error)}`);
    }
} else if (instance) {
    notes.push('app-page patch not registered, so its behaviour was not exercised');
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
    if (sandbox.document.head.children.some((e) => e.tagName === 'STYLE')) {
        failures.push('onDismount left the stylesheet in the document');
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
