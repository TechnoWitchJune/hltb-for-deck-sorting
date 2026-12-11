import { DialogButtonPrimary, Navigation } from '@decky/ui';
import { FaRegClock } from 'react-icons/fa';
import useHltb from '../../hooks/useHltb';
import { usePreference, useStyle } from '../../hooks/useStyle';
import style from './style';
import { useEffect, useState } from 'react';
import { useStatPreferences } from '../../hooks/useStatPreferences';
import useLocalization from '../../hooks/useLocalization';
import { appearanceVars, useAppearance } from '../../hooks/useAppearance';

type GameStatsProps = {
    game: string;
    appId: number;
    id: string;
};

export const GameStats = ({ game, appId, id }: GameStatsProps) => {
    const [gameLaunching, setGameLaunching] = useState<boolean>(false);
    const lang = useLocalization();
    const handleGameActionStart = (
        _actionType: number,
        strAppId: string,
        actionName: string
    ) => {
        const gameActionAppId = parseInt(strAppId);
        if (
            actionName == 'LaunchApp' &&
            appId == gameActionAppId &&
            !gameLaunching
        ) {
            setGameLaunching(true);
        } else {
            setGameLaunching(false);
        }
    };

    const onGameActionStart = SteamClient.Apps.RegisterForGameActionStart(
        handleGameActionStart
    );
    /*
      The end event carries only the action id -- no appid and no action name --
      so it can never match the LaunchApp branch above. This used to be the same
      three-argument handler called with two undefineds, which always fell
      through to clearing the flag; saying that directly is equivalent and lets
      the callback match the signature Steam actually calls it with.
    */
    const onGameActionEnd = SteamClient.Apps.RegisterForGameActionEnd(() =>
        setGameLaunching(false)
    );
    useEffect(() => {
        return function cleanup() {
            onGameActionStart.unregister();
            onGameActionEnd.unregister();
        };
    }, []);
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
                      react-icons rather than the SVG that was linked. It is
                      already a dependency and already tree-shaken to the one
                      icon used, so this needs no new asset, no request at
                      render time, and raises no question about redistributing
                      someone else's artwork. Colour and size come from the
                      stylesheet, which is why the icon itself is unstyled.
                    */
                    <span className="hltb-playbar-clock">
                        <FaRegClock />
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
