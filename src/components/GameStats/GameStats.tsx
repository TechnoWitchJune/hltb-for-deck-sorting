import { DialogButtonPrimary, Navigation } from '@decky/ui';
import { useEffect, useRef } from 'react';
import useHltb from '../../hooks/useHltb';
import { usePreference, useStyle } from '../../hooks/useStyle';
import { useStatPreferences } from '../../hooks/useStatPreferences';
import useLocalization from '../../hooks/useLocalization';
import { appearanceVars, useAppearance } from '../../hooks/useAppearance';
import { ClockIcon } from './ClockIcon';
import { ensureStyleSheet } from '../../services/styleSheet';

type GameStatsProps = {
    game: string;
    appId: number;
    id: string;
};

export const GameStats = ({ game, appId, id }: GameStatsProps) => {
    const lang = useLocalization();
    const wrapper = useRef<HTMLDivElement>(null);

    /*
      The stylesheet is installed once at plugin load, into the main document.
      This is a safety net for the case where Steam renders the app page in a
      different window than the one the plugin loaded into, where that sheet
      would not apply and every layout would render unstyled.

      Only ever adds, and only when absent, so it cannot reintroduce the
      add/remove churn that moving the sheet out of this component removed: see
      services/styleSheet.ts.
    */
    useEffect(() => {
        ensureStyleSheet(wrapper.current?.ownerDocument);
    }, []);

    /*
      Nothing here reacts to a game launching, deliberately.

      This used to hide itself while the game being launched started up, by
      flipping the wrapper to display:none, and that toggle was the first thing
      blamed for the screen blinking when Play was pressed. It was not the
      cause: removing it left the flicker exactly where it was.

      It stays removed all the same, because it was protecting against nothing.
      Steam's launch screen is a full-screen overlay above the app page, so
      there was never anything for the panel to get out of the way of, and
      changing how this element is painted on the frames Steam uses to animate
      that overlay is the one thing worth not doing here.

      What the flicker actually was: a stylesheet entering and leaving the
      document as the panel was unspliced and respliced (now installed once at
      load, see services/styleSheet.ts), the page component being handed to
      React as a new type every render (see patches/LibraryApp.tsx), and every
      layout but one asking the compositor for a layer inside the hero view via
      a transform (see the note at the top of sheet.ts).
    */

    const {
        mainStat,
        mainPlusStat,
        completeStat,
        allStylesStat,
        gameId,
        showStats,
    } = useHltb(appId, game);
    const { showMain, showMainPlus, showComplete, showAllStyles } =
        useStatPreferences();
    const hltbStyle = useStyle();
    const hideDetails = usePreference();
    const appearance = useAppearance();
    const baseClass = hltbStyle === null ? 'hltb-info-absolute' : 'hltb-info';
    // Hidden when there is nothing to show, or the user has hidden this game.
    const hide =
        (mainStat === mainPlusStat &&
            mainPlusStat === completeStat &&
            completeStat === allStylesStat &&
            allStylesStat === '--') ||
        !showStats;
    let hltbInfoStyle = '';
    switch (hltbStyle) {
        case 'clean':
        case 'clean-left':
            hltbInfoStyle = 'hltb-info-clean';
            break;
        case 'clean-default':
            hltbInfoStyle = 'hltb-info-clean-default';
            break;
        case 'vertical-right':
        case 'vertical-left':
            hltbInfoStyle = 'hltb-info-vertical';
            break;
        case 'playbar':
            hltbInfoStyle = 'hltb-info-playbar';
            break;
    }
    const hltbInfoPosition =
        hltbStyle === 'clean-left'
            ? 'hltb-info-clean-left'
            : hltbStyle === 'vertical-left'
            ? 'hltb-info-vertical-left'
            : '';
    const isVertical =
        hltbStyle === 'vertical-right' || hltbStyle === 'vertical-left';
    /*
      Inline labels are offered on the horizontal strips only, so the class is
      only applied there -- a stored `true` must not leak into a layout whose
      control for it is hidden, or the setting becomes invisible and
      unexplainable. They matter most in the play bar, where the slot is a gap
      in someone else's row and height is the scarcest thing there is.
    */
    const isHorizontalBar =
        hltbStyle === 'clean-default' || hltbStyle === 'playbar';
    const inlineLabels = isHorizontalBar && appearance.inlineLabels;
    /*
      The wordmark, clock and label swap are play-bar only, and the classes are
      applied only there for the same reason as inline labels: a stored `true`
      must not take effect in a layout whose control for it is hidden.
    */
    const isPlaybar = hltbStyle === 'playbar';
    const swapLabels = isPlaybar && appearance.swapLabels;
    const btnStyle =
        isHorizontalBar || hltbStyle === 'default'
            ? ''
            : 'hltb-details-btn-clean';

    /*
      The per-stat rows carry their visibility inline, which overrides the
      stylesheet -- so this is also what decides their layout, and it has to
      agree with the sheet rather than fight it. Getting this wrong is silent:
      the CSS looks right and simply never applies.

      'block' stacks the value over the label, which is what every layout wants
      by default. 'flex' is for the inline-label option, matching
      .hltb-inline-labels in style.tsx.
    */
    const rowDisplay = (show: boolean) =>
        show ? (inlineLabels || isPlaybar ? 'flex' : 'block') : 'none';

    return (
        <div
            id={id}
            ref={wrapper}
            style={{
                display: hide ? 'none' : 'block',
                // The appearance preferences reach the stylesheet from here, so
                // one wrapper carries them for every rule below it.
                ...appearanceVars(appearance),
            }}
        >
            <div
                className={`${baseClass} ${hltbInfoStyle} ${hltbInfoPosition} ${
                    inlineLabels ? 'hltb-inline-labels' : ''
                } ${swapLabels ? 'hltb-swap-labels' : ''}`}
            >
                {isPlaybar && appearance.showWordmark && (
                    <div className="hltb-playbar-wordmark">HowLongToBeat</div>
                )}
                {isPlaybar && appearance.showClock && (
                    /*
                      Drawn here rather than pulled from an icon font, because
                      the hands have to be holes in the disc and a glyph cannot
                      do that -- see ClockIcon. Colour and size arrive through
                      the stylesheet, which is why it takes no props.
                    */
                    <span className="hltb-playbar-clock">
                        <ClockIcon />
                    </span>
                )}
                <ul
                    style={
                        isVertical
                            ? undefined
                            : {
                                  display: 'flex',
                                  justifyContent: 'space-evenly',
                              }
                    }
                >
                    <li style={{ display: rowDisplay(showMain) }}>
                        <p className="hltb-gametime">
                            {mainStat} {lang('hours')}
                        </p>
                        <p className="hltb-label">{lang('mainStory')}</p>
                    </li>
                    <li style={{ display: rowDisplay(showMainPlus) }}>
                        <p className="hltb-gametime">
                            {mainPlusStat} {lang('hours')}
                        </p>
                        <p className="hltb-label">{lang('mainPlusExtras')}</p>
                    </li>
                    <li style={{ display: rowDisplay(showComplete) }}>
                        <p className="hltb-gametime">
                            {completeStat} {lang('hours')}
                        </p>
                        <p className="hltb-label">{lang('completionist')}</p>
                    </li>
                    <li style={{ display: rowDisplay(showAllStyles) }}>
                        <p className="hltb-gametime">
                            {allStylesStat} {lang('hours')}
                        </p>
                        <p className="hltb-label">{lang('allStyles')}</p>
                    </li>
                    {gameId && !hideDetails && (
                        <li>
                            <DialogButtonPrimary
                                className={`hltb-details-btn ${btnStyle}`}
                                onClick={() =>
                                    Navigation.NavigateToExternalWeb(
                                        `https://howlongtobeat.com/game/${gameId}`
                                    )
                                }
                            >
                                {lang('viewDetails')}
                            </DialogButtonPrimary>
                        </li>
                    )}
                </ul>
            </div>
        </div>
    );
};
