import { routerHook } from '@decky/api';
import { afterPatch } from '@decky/ui';
import { ReactElement } from 'react';
import { GameStats } from '../components/GameStats/GameStats';
import { normalize } from '../utils';

/*
  SteamUI's own elements, which this file walks and splices a component into.

  @types/react 19 defaults ReactElement's props to `unknown` rather than `any`,
  which makes every property access below an error. Typing them properly is not
  possible: none of this shape is declared by Steam or by @decky/ui, it is
  discovered by inspection and it changes between client builds. That is why
  every lookup here is optional-chained, and why both handlers below catch
  everything they can throw.
*/
type SteamElement = ReactElement<any>;

const PANEL_ID = 'hltb-sorting';

/*
  Everything in this file runs inside Steam's own render, so a throw here is not
  this plugin's problem to survive -- it is Steam's. React unwinds to the nearest
  error boundary, which recovers by remounting the subtree it guards, and on this
  page that subtree is the full-screen hero view.

  The try/catch the old comment here claimed already existed did not: index.tsx
  wraps patchAppPage(), which only *registers* these handlers. They are called
  later, by Steam, with nothing of this plugin's on the stack.
*/
const guard = <T,>(label: string, fallback: T, fn: () => T): T => {
    try {
        return fn();
    } catch (error) {
        reportOnce(label, `[HLTB for Deck Sorting] ${label} failed:`, error);
        return fallback;
    }
};

/*
  Said once per reason, not once per render.

  Everything in this file is on a render path that runs whenever the page
  re-renders, so a condition that holds at all usually holds every frame. A
  selector that has stopped matching is worth one line in the console and is not
  worth thousands -- the flood is both useless to read and, on a Deck, work
  being done on the frames this change exists to keep clear.
*/
const reported = new Set<string>();
const reportOnce = (key: string, ...args: unknown[]) => {
    if (reported.has(key)) return;
    reported.add(key);
    console.error(...args);
};

/**
 * The panel element, reused for as long as the page is showing the same game.
 *
 * React compares elements by identity before it compares anything else, so
 * handing it the same object each render is the cheapest possible update. A new
 * element every render is not wrong, but it is work on a page that re-renders
 * for reasons as small as a focus change -- and this one is spliced in during a
 * launch, which is the worst moment to be giving React something to diff.
 */
const panels = new Map<string, SteamElement>();
const PANEL_CACHE_LIMIT = 8;

const panelFor = (appId: number, game: string): SteamElement => {
    const key = `${appId}:${game}`;
    const cached = panels.get(key);
    if (cached) return cached;
    const panel = (
        <GameStats key={PANEL_ID} id={PANEL_ID} game={game} appId={appId} />
    );
    // Bounded, because this is keyed by every game whose page is opened in a
    // session. Insertion order, so the oldest goes first.
    if (panels.size >= PANEL_CACHE_LIMIT) {
        const oldest = panels.keys().next().value;
        if (oldest !== undefined) panels.delete(oldest);
    }
    panels.set(key, panel);
    return panel;
};

/**
 * Which game the page being rendered is for.
 *
 * Module state rather than a closure, because the handler that needs it is
 * installed once per page component (see wrapPageType) while the values change
 * per page. Safe because React renders synchronously on one thread: the outer
 * handler below sets this and returns the element whose type the inner handler
 * belongs to, so the inner one always runs between that assignment and the next.
 */
let current: { appId: number; game: string } | null = null;

/**
 * Splice the panel into the row of blocks below the artwork.
 *
 * Installed on a per-page-component basis by wrapPageType, so it closes over
 * nothing and reads the game from `current`.
 */
const spliceHandler = (_: Record<string, unknown>[], ret2: SteamElement) =>
    guard('app page splice', ret2, () => {
        const page = current;
        if (!page) return ret2;

        const componentToSplice =
            ret2?.props?.children?.[1]?.props?.children?.props?.children;
        if (!Array.isArray(componentToSplice)) return ret2;

        const panel = panelFor(page.appId, page.game);

        const hltbComponentIndex = componentToSplice.findIndex(
            (child: SteamElement) => child?.props?.id === PANEL_ID
        );
        if (hltbComponentIndex > -1) {
            componentToSplice.splice(hltbComponentIndex, 1, panel);
            return ret2;
        }

        // We want to splice into the component before this point
        const spliceIndex = componentToSplice.findIndex(
            (child: SteamElement) =>
                child?.props?.childFocusDisabled !== undefined &&
                child?.props?.navRef !== undefined &&
                child?.props?.children?.props?.details !== undefined &&
                child?.props?.children?.props?.overview !== undefined &&
                child?.props?.children?.props?.bFastRender !== undefined
        );

        if (spliceIndex > -1) {
            componentToSplice.splice(spliceIndex, 0, panel);
        } else {
            /*
              Appended rather than skipped, which is what this did -- it logged
              and left the panel out of the array entirely, so React unmounted
              it and mounted it again on the next render that did match. That is
              a visible blink, and pressing Play is exactly the kind of render
              that changes this page's shape.

              A panel in the wrong place for a frame is strictly better than a
              panel that remounts. The error stays, because a selector that has
              stopped matching is still worth knowing about.
            */
            reportOnce(
                'splice target',
                'hltb-for-deck-sorting could not find where to splice; appending instead'
            );
            componentToSplice.push(panel);
        }
        return ret2;
    });

/**
 * The page component, wrapped once, with the splice handler already on it.
 *
 * `wrapReactType` from @decky/ui is what this replaces. It writes its
 * already-wrapped marker onto the *element*, not onto the shared component the
 * element points at -- and Steam builds a fresh element every render, so the
 * marker is never seen and the component is cloned again every time. React
 * compares element types by identity, so a new clone per render means it unmounts
 * the whole page and mounts a new one, every render. On a launch that is a
 * full-screen teardown at the exact moment Steam is animating one.
 *
 * Keyed on the original component so the clone is made once and reused, which
 * also means the handler below is installed once instead of stacking a new copy
 * per render. Steam's own object is never touched: the clone is this plugin's,
 * and dropping the route patch is enough to stop using it.
 */
const wrappedTypes = new WeakMap<object, any>();

const wrapPageType = (element: SteamElement): boolean => {
    const original: unknown = element?.type;
    if (!original || typeof original !== 'object') {
        /*
          A function component cannot be shallow-copied into something React
          will still render, so there is nothing safe to do here. Leaving the
          element alone costs the panel on this page; the alternative is handing
          React a plain object where a component belongs.
        */
        return false;
    }
    let wrapped = wrappedTypes.get(original);
    if (!wrapped) {
        wrapped = {
            ...(original as Record<string, unknown>),
            __DECKY_WRAPPED: true,
        };
        afterPatch(wrapped, 'type', spliceHandler);
        wrappedTypes.set(original, wrapped);
    }
    (element as { type: unknown }).type = wrapped;
    return true;
};

/*
  Marks a props object this plugin has already patched.

  afterPatch has no dedupe of its own: patching the same object twice wraps the
  wrapper, and every call then runs both handlers. Steam may hand back the same
  props object each time the route renders, so this has to be checked rather than
  assumed. Per-object, so fresh props objects are still each patched once.
*/
const PATCH_MARKER = '__hltbSortingRenderFuncPatched';

// I hate this method
export const patchAppPage = () => {
    return routerHook.addPatch(
        '/library/app/:appid',
        (props: { path: string; children: SteamElement }) =>
            guard('app page patch', props, () => {
                const routeProps = props?.children?.props as
                    | Record<string, unknown>
                    | undefined;
                if (
                    !routeProps ||
                    typeof routeProps.renderFunc !== 'function' ||
                    routeProps[PATCH_MARKER]
                ) {
                    return props;
                }
                routeProps[PATCH_MARKER] = true;

                afterPatch(
                    routeProps,
                    'renderFunc',
                    (_: Record<string, unknown>[], ret1: SteamElement) =>
                        guard('app page render', ret1, () => {
                            const overview =
                                ret1?.props?.children?.props?.overview;
                            if (!overview?.appid) return ret1;

                            current = {
                                appId: overview.appid,
                                game: normalize(overview.display_name),
                            };
                            wrapPageType(ret1.props.children);
                            return ret1;
                        })
                );
                return props;
            })
    );
};
