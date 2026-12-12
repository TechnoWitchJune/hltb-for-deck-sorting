import { SHEET } from '../components/GameStats/sheet';

/**
 * The stats block's stylesheet, installed in the document rather than rendered
 * by the component that uses it.
 *
 * It used to be a <style> element returned by GameStats, which meant the sheet
 * lived inside a subtree that is spliced into Steam's app page on every render
 * of that page. Any render where the splice did not happen -- and a game launch
 * is exactly such a render -- unmounted the panel and took the stylesheet out of
 * the document with it, to be appended again on the next one. Adding or removing
 * a stylesheet invalidates style for the whole document, and that was landing on
 * the frames Steam uses to animate the launch overlay.
 *
 * Installed once at plugin load and removed on dismount, so no render can touch
 * it. Everything configurable arrives as a custom property on the panel's
 * wrapper instead, which is a subtree-local invalidation and costs nothing.
 */
export const STYLE_SHEET_ID = 'hltb-sorting-style';

/**
 * `document` is absent when the bundle is evaluated outside a browser, which is
 * what the load harness does. Returning null rather than throwing keeps this
 * callable from plugin load unconditionally.
 */
const mainDocument = (): Document | null =>
    typeof document === 'undefined' ? null : document;

/**
 * Install the sheet into `doc` if it is not already there. Idempotent, and never
 * removes anything, so calling it from a render path cannot cause the churn this
 * module exists to avoid.
 *
 * Takes a document because Steam renders its UI into more than one window, and
 * a stylesheet in one is invisible in another. The panel passes its own
 * `ownerDocument`, so whichever window the app page is in, the sheet is there.
 *
 * Returns whether the sheet is present afterwards, which the load harness
 * asserts on.
 */
export function ensureStyleSheet(
    doc: Document | null = mainDocument()
): boolean {
    if (!doc?.head) return false;
    if (doc.getElementById(STYLE_SHEET_ID)) return true;
    const element = doc.createElement('style');
    element.id = STYLE_SHEET_ID;
    element.textContent = SHEET;
    doc.head.appendChild(element);
    return true;
}

/** Take the sheet out again, for onDismount. */
export function removeStyleSheet(doc: Document | null = mainDocument()): void {
    doc?.getElementById(STYLE_SHEET_ID)?.remove();
}
