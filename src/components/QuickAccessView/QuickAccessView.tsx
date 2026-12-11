import {
    PanelSection,
    PanelSectionRow,
    ButtonItem,
    Router,
    DropdownItem,
    ToggleField,
    SliderField,
} from '@decky/ui';
import {
    clearCache,
    hideDetailsKey,
    styleKey,
    updateCache,
} from '../../hooks/Cache';
import { usePreference, useStyle } from '../../hooks/useStyle';
import { useStatPreferences } from '../../hooks/useStatPreferences';
import useLocalization from '../../hooks/useLocalization';
import { useAppearanceState } from '../../hooks/useAppearance';
import { FONT_CHOICES, normalizeHex } from '../../services/appearance';
import { HexField } from './HexField';
import { BackfillSection } from './BackfillSection';

export const QuickAccessView = () => {
    const handleClearCache = () => {
        void clearCache();
        Router.CloseSideMenus();
    };
    const style = useStyle();
    // probably overkill for something so simple but it's fine :)
    const hideDetails = usePreference();

    const preferences = useStatPreferences();
    const [appearance, setAppearance, resetAppearance] = useAppearanceState();

    const lang = useLocalization();

    const styleOptions = [
        { data: 0, label: lang('default'), value: 'default' },
        { data: 1, label: lang('clean'), value: 'clean' },
        { data: 2, label: lang('cleanLeft'), value: 'clean-left' },
        { data: 3, label: lang('cleanDefault'), value: 'clean-default' },
        { data: 4, label: lang('verticalRight'), value: 'vertical-right' },
        { data: 5, label: lang('verticalLeft'), value: 'vertical-left' },
        { data: 6, label: lang('playbar'), value: 'playbar' },
    ] as const;

    /*
      The panel fill only has a visible effect on the floating layouts, and the
      margin and padding only on the vertical one -- the default style draws its
      own bar across the page, and the clean styles position themselves. Hiding
      each control where it does nothing keeps the panel honest.
    */
    const isFloating =
        style === 'clean' ||
        style === 'clean-left' ||
        style === 'clean-default' ||
        style === 'vertical-right' ||
        style === 'vertical-left' ||
        style === 'playbar';
    const isVertical = style === 'vertical-right' || style === 'vertical-left';
    /*
      Padding, row spacing and the vertical nudge apply to every layout that
      draws its own box, which is all of them except the built-in default. Only
      the bar height is specific to the vertical bars, since it is the one
      measurement the others do not have.
    */
    const hasOwnBox = isFloating;
    /*
      Inline labels suit the horizontal strips, where stacking costs height and
      height is what is scarce; in a narrow floating column the same change
      only widens the box over the artwork. See inlineLabels in appearance.ts.
    */
    const isHorizontalBar = style === 'clean-default' || style === 'playbar';
    const isPlaybar = style === 'playbar';

    const fontOptions = FONT_CHOICES.map((choice, index) => ({
        data: index,
        label: choice.label,
    }));
    const selectedFont = Math.max(
        0,
        FONT_CHOICES.findIndex(
            (choice) => choice.value === appearance.fontFamily
        )
    );

    return (
        <>
            <BackfillSection />

            <PanelSection>
                <PanelSectionRow>
                    <DropdownItem
                        label={lang('hltbStyle')}
                        description={lang('cleanDesc')}
                        menuLabel={lang('hltbStyle')}
                        rgOptions={styleOptions.map((o) => ({
                            data: o.data,
                            label: o.label,
                        }))}
                        selectedOption={
                            styleOptions.find((o) => o.value === style)?.data ||
                            0
                        }
                        onChange={(newVal: { data: number; label: string }) => {
                            const newStyle =
                                styleOptions.find((o) => o.data === newVal.data)
                                    ?.value || 'default';
                            updateCache(styleKey, newStyle);
                        }}
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('hideViewDetails')}
                        description={lang('hideViewDetailsDesc')}
                        checked={hideDetails}
                        onChange={(checked) =>
                            updateCache(hideDetailsKey, checked)
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleMainStat')}
                        description={lang('toggleMainStatDesc')}
                        checked={preferences.showMain}
                        onChange={(showMain) =>
                            preferences.setPreferences({ showMain })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleMainPlusStat')}
                        description={lang('toggleMainPlusStatDesc')}
                        checked={preferences.showMainPlus}
                        onChange={(showMainPlus) =>
                            preferences.setPreferences({ showMainPlus })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleCompletionistStat')}
                        description={lang('toggleCompletionistStatDesc')}
                        checked={preferences.showComplete}
                        onChange={(showComplete) =>
                            preferences.setPreferences({ showComplete })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleAllPlayStylesStat')}
                        description={lang('toggleAllPlayStylesStatDesc')}
                        checked={preferences.showAllStyles}
                        onChange={(showAllStyles) =>
                            preferences.setPreferences({ showAllStyles })
                        }
                    />
                </PanelSectionRow>
            </PanelSection>

            <PanelSection title={lang('appearance')}>
                <PanelSectionRow>
                    <SliderField
                        label={lang('fontSize')}
                        description={`${appearance.fontSize}px`}
                        value={appearance.fontSize}
                        min={10}
                        max={40}
                        step={1}
                        showValue={false}
                        onChange={(fontSize: number) =>
                            setAppearance({ fontSize })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <SliderField
                        label={lang('labelFontSize')}
                        description={`${appearance.labelFontSize}px`}
                        value={appearance.labelFontSize}
                        min={6}
                        max={24}
                        step={1}
                        showValue={false}
                        onChange={(labelFontSize: number) =>
                            setAppearance({ labelFontSize })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <DropdownItem
                        label={lang('fontFamily')}
                        menuLabel={lang('fontFamily')}
                        rgOptions={fontOptions}
                        selectedOption={selectedFont}
                        onChange={(newVal: { data: number }) =>
                            setAppearance({
                                fontFamily:
                                    FONT_CHOICES[newVal.data]?.value ?? '',
                            })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <HexField
                        label={lang('textColor')}
                        description={lang('inheritWhenEmpty')}
                        value={appearance.textColor}
                        onCommit={(textColor) => setAppearance({ textColor })}
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <HexField
                        label={lang('labelColor')}
                        description={lang('inheritWhenEmpty')}
                        value={appearance.labelColor}
                        onCommit={(labelColor) => setAppearance({ labelColor })}
                    />
                </PanelSectionRow>
                {isFloating && (
                    <PanelSectionRow>
                        <HexField
                            label={lang('backgroundColor')}
                            value={appearance.backgroundColor}
                            onCommit={(backgroundColor) =>
                                setAppearance({
                                    // Empty is meaningless for the panel fill:
                                    // the opacity slider is how it is removed.
                                    backgroundColor:
                                        normalizeHex(backgroundColor) ??
                                        appearance.backgroundColor,
                                })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isFloating && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('backgroundOpacity')}
                            description={`${appearance.backgroundOpacity}%`}
                            value={appearance.backgroundOpacity}
                            min={0}
                            max={100}
                            step={5}
                            showValue={false}
                            onChange={(backgroundOpacity: number) =>
                                setAppearance({ backgroundOpacity })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isVertical && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('panelMargin')}
                            description={
                                appearance.margin === 0
                                    ? lang('panelMarginFlush')
                                    : `${appearance.margin}px`
                            }
                            value={appearance.margin}
                            min={0}
                            max={60}
                            step={2}
                            showValue={false}
                            onChange={(margin: number) =>
                                setAppearance({ margin })
                            }
                        />
                    </PanelSectionRow>
                )}
                {hasOwnBox && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('panelPadding')}
                            description={`${appearance.padding}px`}
                            value={appearance.padding}
                            min={0}
                            max={40}
                            step={2}
                            showValue={false}
                            onChange={(padding: number) =>
                                setAppearance({ padding })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isVertical && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('barHeight')}
                            description={`${
                                appearance.barHeightPercent
                            }% ${lang('barHeightDesc')}`}
                            value={appearance.barHeightPercent}
                            min={20}
                            max={100}
                            step={5}
                            showValue={false}
                            onChange={(barHeightPercent: number) =>
                                setAppearance({ barHeightPercent })
                            }
                        />
                    </PanelSectionRow>
                )}
                {hasOwnBox && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('rowGap')}
                            description={`${appearance.rowGap}px`}
                            value={appearance.rowGap}
                            /*
                              Negative closes the space up past touching, so a
                              horizontal strip can be squeezed into a narrow
                              slot. Implemented as a margin rather than a flex
                              gap for exactly this reason -- see style.tsx.
                            */
                            min={-100}
                            max={100}
                            step={2}
                            showValue={false}
                            onChange={(rowGap: number) =>
                                setAppearance({ rowGap })
                            }
                        />
                    </PanelSectionRow>
                )}
                {hasOwnBox && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('textOffset')}
                            /*
                              Signed, so the description says which way rather
                              than leaving the user to work out what a negative
                              pixel count means on screen.
                            */
                            description={
                                appearance.textOffset === 0
                                    ? lang('textOffsetCentred')
                                    : `${Math.abs(appearance.textOffset)}px ${
                                          appearance.textOffset < 0
                                              ? lang('textOffsetUp')
                                              : lang('textOffsetDown')
                                      }`
                            }
                            value={appearance.textOffset}
                            min={-200}
                            max={200}
                            step={5}
                            showValue={false}
                            onChange={(textOffset: number) =>
                                setAppearance({ textOffset })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isPlaybar && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('playbarOffsetX')}
                            description={
                                appearance.playbarOffsetX === 0
                                    ? lang('playbarOffsetXAnchored')
                                    : `${Math.abs(
                                          appearance.playbarOffsetX
                                      )}px ${
                                          appearance.playbarOffsetX < 0
                                              ? lang('playbarOffsetXLeft')
                                              : lang('playbarOffsetXRight')
                                      }`
                            }
                            value={appearance.playbarOffsetX}
                            /*
                              Wide enough to cross the bar either way. The slot
                              this is aimed at moves with the window size and
                              the length of the recorded play time, so the
                              range has to cover finding it rather than nudging
                              a known position.
                            */
                            min={-600}
                            max={600}
                            step={10}
                            showValue={false}
                            onChange={(playbarOffsetX: number) =>
                                setAppearance({ playbarOffsetX })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isHorizontalBar && (
                    <PanelSectionRow>
                        <ToggleField
                            label={lang('inlineLabels')}
                            description={lang('inlineLabelsDesc')}
                            checked={appearance.inlineLabels}
                            onChange={(inlineLabels: boolean) =>
                                setAppearance({ inlineLabels })
                            }
                        />
                    </PanelSectionRow>
                )}
                <PanelSectionRow>
                    <ButtonItem layout="below" onClick={resetAppearance}>
                        {lang('resetAppearance')}
                    </ButtonItem>
                </PanelSectionRow>
            </PanelSection>

            <PanelSection>
                <PanelSectionRow>
                    <ButtonItem layout="below" onClick={handleClearCache}>
                        {lang('clearCache')}
                    </ButtonItem>
                </PanelSectionRow>
            </PanelSection>
        </>
    );
};
