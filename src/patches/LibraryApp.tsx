import { routerHook } from '@decky/api';
import { afterPatch, wrapReactType } from '@decky/ui';
import { ReactElement } from 'react';
import { GameStats } from '../components/GameStats/GameStats';
import { normalize } from '../utils';

/*
  SteamUI's own elements, which this file walks and splices a component into.

  @types/react 19 defaults ReactElement's props to `unknown` rather than `any`,
  which makes every property access below an error. Typing them properly is not
  possible: none of this shape is declared by Steam or by @decky/ui, it is
  discovered by inspection and it changes between client builds. That is why
  every lookup here is optional-chained and why the caller wraps the whole patch
  in a try/catch -- the types would be a guess, but the guards are real.
*/
type SteamElement = ReactElement<any>;

// I hate this method
export const patchAppPage = () => {
    return routerHook.addPatch(
        '/library/app/:appid',
        (props: { path: string; children: SteamElement }) => {
            afterPatch(
                props.children.props,
                'renderFunc',
                (_: Record<string, unknown>[], ret1: SteamElement) => {
                    const game: string = normalize(
                        ret1.props.children.props.overview.display_name
                    );
                    const appId: number =
                        ret1.props.children.props.overview.appid;
                    wrapReactType(ret1.props.children);
                    afterPatch(
                        ret1.props.children.type,
                        'type',
                        (_1: Record<string, unknown>[], ret2: SteamElement) => {
                            const componentToSplice =
                                ret2.props.children?.[1]?.props.children.props
                                    .children;
                            // This always seems to be -1
                            const hltbComponentIndex =
                                componentToSplice?.findIndex(
                                    (child: SteamElement) => {
                                        return (
                                            child?.props?.id === 'hltb-sorting'
                                        );
                                    }
                                );

                            // We want to splice into the component before this point
                            const spliceIndex = componentToSplice?.findIndex(
                                (child: SteamElement) => {
                                    return (
                                        child?.props?.childFocusDisabled !==
                                            undefined &&
                                        child?.props?.navRef !== undefined &&
                                        child?.props?.children?.props
                                            ?.details !== undefined &&
                                        child?.props?.children?.props
                                            ?.overview !== undefined &&
                                        child?.props?.children?.props
                                            ?.bFastRender !== undefined
                                    );
                                }
                            );

                            const component = (
                                <GameStats
                                    id="hltb-sorting"
                                    game={game}
                                    appId={appId}
                                />
                            );

                            if (hltbComponentIndex < 0) {
                                if (spliceIndex > -1) {
                                    componentToSplice?.splice(
                                        spliceIndex,
                                        0,
                                        component
                                    );
                                } else {
                                    console.error(
                                        'hltb-for-deck-sorting could not find where to splice!'
                                    );
                                }
                            } else {
                                componentToSplice?.splice(
                                    hltbComponentIndex,
                                    1,
                                    component
                                );
                            }
                            return ret2;
                        }
                    );
                    return ret1;
                }
            );
            return props;
        }
    );
};
