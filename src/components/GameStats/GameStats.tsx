import { DialogButtonPrimary, Navigation } from '@decky/ui';
import useHltb from '../../hooks/useHltb';
import { usePreference, useStyle } from '../../hooks/useStyle';
import style from './style';
import { useEffect, useState } from 'react';
import { useStatPreferences } from '../../hooks/useStatPreferences';
import useLocalization from '../../hooks/useLocalization';
import { appearanceVars, useAppearance } from '../../hooks/useAppearance';
import { ClockIcon } from './ClockIcon';

type GameStatsProps = {
    game: string;
    appId: number;
    id: string;
};

export const GameStats = ({ game, appId, id }: GameStatsProps) => {
    const [gameLaunching, setGameLaunching] = useState<boolean>(false);
    const lang = useLocalization();

    /*
      Registered in an effect, which is the whole of the launch-flicker fix.

      These two calls used to sit in the render body, with a cleanup effect that
      captured only the first render's handles. So every re-render registered
      another pair of listeners and orphaned the previous pair, and nothing ever
      unregistered them. This component re-renders readily -- four settings
      hooks resolve from storage after mount, and since settings became live it
      re-renders on any settings write as well -- so by the time Play is pressed
      there are many listeners, not one.

      Pressing Play then fired all of them. Each closed over the gameLaunching
      value from its own render, and the old handler's condition included
      `!gameLaunching`, so listeners disagreed: some set it true and some set it
      false, in a burst. The wrapper's display flipped between none and block
      several times, and because this element is spliced into Steam's hero view
      with absolutely positioned, transformed children, each flip forced a
      layout and paint of the whole page. That is the flicker.

      The handler is also stateless now. Assigning the condition directly rather
      than toggling makes it idempotent -- React drops a state update that does
      not change the value -- so even a duplicate event cannot produce a second
      render. The end event carries only an action id, no appid, so it can only
      ever clear the flag.
    */
    useEffect(() => {
        const onStart = SteamClient.Apps.RegisterForGameActionStart(
            (_actionType: number, strAppId: string, actionName: string) => {
                setGameLaunching(
                    actionName === 'LaunchApp' &&
                        appId === Number.parseInt(strAppId, 10)
                );
            }
        );
        const onEnd = SteamClient.Apps.RegisterForGameActionEnd(() =>
            setGameLaunching(false)
        );
        return () => {
            onStart.unregister();
            onEnd.unregister();
        };
    }, [appId]);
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
    // Hide if there are no stats, show stats is false, all stats are hidden, or the game is launching
    const hide =
        (mainStat === mainPlusStat &&
            mainPlusStat === completeStat &&
            completeStat === allStylesStat &&
            allStylesStat === '--') ||
        !showStats ||
        gameLaunching;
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
            style={{
                display: hide ? 'none' : 'block',
                // The appearance preferences reach the stylesheet from here, so
                // one wrapper carries them for every rule below it.
                ...appearanceVars(appearance),
            }}
        >
            {style}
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
