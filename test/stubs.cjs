/*
  The globals Decky Loader publishes before it evaluates a plugin bundle.

  Split out of loadharness.cjs so the stub surface is readable on its own. The
  set is not invented: it is what frontend/src/index.ts in decky-loader assigns
  to window (SP_REACT, SP_REACTDOM, SP_JSX, DFL) plus the loader API init hook
  that @decky/api connects to at import time.
*/

const React = require('react');
const JSXRuntime = require('react/jsx-runtime');

/** localforage picks a driver at import; give it a synchronous one. */
function makeLocalStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => void store.set(k, String(v)),
        removeItem: (k) => void store.delete(k),
        clear: () => void store.clear(),
        key: (i) => [...store.keys()][i] ?? null,
        get length() {
            return store.size;
        },
    };
}

/**
 * Just enough `document` for a stylesheet to be installed into a head.
 *
 * Exists because the plugin now injects its stylesheet at load instead of
 * rendering a <style> inside the stats panel, and "the sheet is installed once
 * at load and removed on dismount" is exactly the kind of claim this harness
 * can hold to account. Elements are plain objects; nothing here parses CSS.
 */
function makeDocument() {
    const children = [];
    const head = {
        children,
        appendChild: (element) => {
            children.push(element);
            return element;
        },
        removeChild: (element) => {
            const at = children.indexOf(element);
            if (at > -1) children.splice(at, 1);
            return element;
        },
    };
    return {
        head,
        createElement: (tag) => {
            const element = {
                tagName: String(tag).toUpperCase(),
                id: '',
                textContent: '',
                remove() {
                    head.removeChild(this);
                },
            };
            return element;
        },
        getElementById: (id) => children.find((c) => c.id === id) ?? null,
    };
}

/**
 * Stand-in for @decky/ui, which the real loader exposes as window.DFL.
 *
 * Every component is a plain function so React can render it, and the patch
 * helpers do the least that keeps a caller honest. findModuleChild returns
 * undefined on purpose: that is what happens on a client build whose internals
 * have moved, and it is the case worth exercising rather than avoiding.
 */
function makeDFL(record) {
    /*
      Forwards className and style rather than dropping them.

      Not cosmetic: the library page builds its scroll container by putting
      Steam's scroll classes and an overflow rule on a Focusable, and a stub
      that discarded those props would make the harness unable to tell a page
      that scrolls from one that does not -- it would be asserting on the stub
      instead of on the page.
    */
    const component = (name) =>
        function Stub({ children, className, style, ...rest }) {
            record.rendered.push(name);
            return React.createElement(
                'div',
                {
                    'data-stub': name,
                    className,
                    style,
                    // Steam reads this to pick a navigation axis, and the page
                    // sets it, so it should survive into the output too.
                    'flow-children': rest['flow-children'],
                },
                children
            );
        };

    const components = [
        'ButtonItem',
        'DialogButton',
        'DialogButtonPrimary',
        'Dropdown',
        'DropdownItem',
        'Focusable',
        'MenuItem',
        'ModalRoot',
        'PanelSection',
        'PanelSectionRow',
        'ProgressBarWithInfo',
        'SliderField',
        'Spinner',
        'SteamSpinner',
        'TextField',
        'ToggleField',
    ];

    const dfl = {
        staticClasses: { Title: 'stub-title' },
        /*
          Steam's scroll classes, which the library page uses to build its
          scroll container. Present here so the harness renders the normal path
          rather than only the degraded one; the page resolves them defensively
          because a real client can genuinely lack them.
        */
        scrollClasses: {
            ScrollPanel: 'stub-scroll-panel',
            ScrollY: 'stub-scroll-y',
            ScrollX: 'stub-scroll-x',
            ScrollBoth: 'stub-scroll-both',
        },
        Navigation: { Navigate: () => {}, NavigateToExternalWeb: () => {} },
        Router: { CloseSideMenus: () => {} },
        afterPatch: (target, prop, handler) => {
            record.patched.push(prop);
            const original = target[prop];
            target[prop] = function (...args) {
                return handler(args, original && original.apply(this, args));
            };
            return { unpatch: () => void (target[prop] = original) };
        },
        wrapReactType: (el) => el,
        findInReactTree: () => undefined,
        // Deliberately empty: see the note above.
        findModuleChild: () => undefined,
        fakeRenderComponent: (fn) => (typeof fn === 'function' ? fn() : fn),
    };
    for (const name of components) dfl[name] = component(name);
    return dfl;
}

/**
 * The loader-side API object @decky/api's connect() returns.
 *
 * fetchNoCors records rather than resolves: nothing should reach the network
 * while a plugin loads, so a call here is a finding, not a fixture.
 */
function makeLoaderApi(record) {
    return {
        _version: 2,
        call: async () => undefined,
        callable: () => async () => undefined,
        addEventListener: () => () => {},
        removeEventListener: () => {},
        routerHook: {
            addRoute: (path, component) =>
                record.routes.push({ path, component }),
            removeRoute: (path) => {
                const i = record.routes.findIndex((r) => r.path === path);
                if (i >= 0) record.routes.splice(i, 1);
            },
            addPatch: (path, fn) => {
                record.patches.push({ path, fn });
                return fn;
            },
            removePatch: (path) => {
                const i = record.patches.findIndex((p) => p.path === path);
                if (i >= 0) record.patches.splice(i, 1);
            },
            addGlobalComponent: () => {},
            removeGlobalComponent: () => {},
        },
        toaster: { toast: () => ({ dismiss: () => {} }) },
        openFilePicker: async () => ({ path: '', realpath: '' }),
        executeInTab: async () => ({ success: true, result: null }),
        injectCssIntoTab: () => '',
        removeCssFromTab: () => {},
        fetchNoCors: async (url) => {
            record.fetched.push(String(url));
            return {
                ok: false,
                status: 500,
                json: async () => ({}),
                text: async () => '',
            };
        },
        getExternalResourceURL: (u) => u,
        useQuickAccessVisible: () => true,
    };
}

/** A library big enough that an unbounded loop over it would be obvious. */
function makeApps(count = 500) {
    return Array.from({ length: count }, (_, i) => ({
        appid: 1000 + i,
        display_name: `Test Game ${i}`,
        installed: i % 3 === 0,
        BIsShortcut: () => i % 50 === 0,
    }));
}

/**
 * Build the sandbox the bundle is evaluated in.
 *
 * `record` collects everything the plugin did to the host, so the harness can
 * assert on it afterwards instead of inspecting the bundle.
 */
function makeSandbox() {
    const record = {
        routes: [],
        patches: [],
        fetched: [],
        rendered: [],
        patched: [],
        warnings: [],
        errors: [],
    };

    const sandbox = {
        console: {
            ...console,
            warn: (...args) => record.warnings.push(args.join(' ')),
            error: (...args) => record.errors.push(args.join(' ')),
        },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        queueMicrotask,
        process,
        require,
        URL,
        TextEncoder,
        TextDecoder,

        SP_REACT: React,
        SP_REACTDOM: { createPortal: (c) => c, createRoot: () => ({}) },
        SP_JSX: JSXRuntime,
        DFL: makeDFL(record),

        __DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit:
            { connect: () => makeLoaderApi(record) },

        SteamClient: {
            Apps: {
                RegisterForGameActionStart: () => ({ unregister: () => {} }),
                RegisterForGameActionEnd: () => ({ unregister: () => {} }),
                RegisterForAppOverviewChanges: () => ({ unregister: () => {} }),
            },
        },
        collectionStore: { allAppsCollection: { allApps: makeApps() } },
        appStore: { GetAppOverviewByAppID: () => null },
        LocalizationManager: { m_rgLocalesToUse: ['en'] },
        localStorage: makeLocalStorage(),
        document: makeDocument(),
    };

    // The bundle is built with `context: 'window'`, and several deps check for
    // globalThis/self rather than window.
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.self = sandbox;
    return { sandbox, record };
}

module.exports = { makeSandbox, React };
