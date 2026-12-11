import { getPreference, getStyle, hideDetailsKey, styleKey } from './Cache';
import { useCachedSetting } from './useCachedSetting';

export type HLTBStyle =
    | 'default'
    | 'clean'
    | 'clean-left'
    | 'clean-default'
    // One stat per row, as a column on the right-hand side (or the left).
    | 'vertical-right'
    | 'vertical-left'
    /*
      A horizontal strip in the play bar below the artwork, in the gap between
      the play-time block and the settings button. The only layout that covers
      no art at all, which is the point of it.
    */
    | 'playbar'
    | null;

export const useStyle = () =>
    /*
      null until the stored value arrives, which the stats block relies on: it
      renders the hidden 'hltb-info-absolute' class while the style is unknown,
      so the panel does not flash in the default layout before settling into the
      chosen one.
    */
    useCachedSetting<HLTBStyle>(styleKey, getStyle, null);

export const usePreference = () =>
    useCachedSetting<boolean>(hideDetailsKey, getPreference, false);
