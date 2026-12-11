import {
    ButtonItem,
    ToggleField,
    Navigation,
    PanelSection,
    PanelSectionRow,
    ProgressBarWithInfo,
    Router,
} from '@decky/ui';
import { fetchNoCors } from '@decky/api';
import { useEffect, useState } from 'react';
import useLocalization from '../../hooks/useLocalization';
import {
    BackfillProgress,
    cancel,
    runFullBackfill,
    subscribe,
} from '../../services/backfill';
import { LIBRARY_ROUTE } from '../../routes';
import { autoFetchKey, getAutoFetch, updateCache } from '../../hooks/Cache';

/**
 * Entry point for the library page and the bulk fetch.
 *
 * The fetch is deliberately a button rather than something that happens on
 * load: it is one request per game against a small volunteer-run site, and
 * several hundred unprompted requests is not a reasonable thing for a plugin to
 * do on install. Newly added games are handled automatically because that is a
 * handful of requests, not hundreds.
 */
export const BackfillSection = () => {
    const lang = useLocalization();
    const [progress, setProgress] = useState<BackfillProgress | null>(null);

    const [autoFetch, setAutoFetch] = useState(false);

    useEffect(() => subscribe(setProgress), []);
    useEffect(() => {
        void getAutoFetch().then(setAutoFetch);
    }, []);

    const running = progress?.running ?? false;
    const percent =
        progress && progress.total > 0
            ? Math.round((progress.done / progress.total) * 100)
            : 0;

    const openLibrary = () => {
        Navigation.Navigate(LIBRARY_ROUTE);
        // Without this the QAM stays over the page it just navigated to.
        Router.CloseSideMenus();
    };

    return (
        <PanelSection title={lang('hltbLibrary')}>
            <PanelSectionRow>
                <ButtonItem layout="below" onClick={openLibrary}>
                    {lang('openLibraryPage')}
                </ButtonItem>
            </PanelSectionRow>

            {running && progress && (
                <PanelSectionRow>
                    <ProgressBarWithInfo
                        nProgress={percent}
                        sOperationText={`${lang('fetchProgress')} ${
                            progress.done
                        }/${progress.total}`}
                        description={progress.current}
                    />
                </PanelSectionRow>
            )}

            {!running && progress && progress.total > 0 && (
                <PanelSectionRow>
                    <div style={{ fontSize: '0.9em', opacity: 0.8 }}>
                        {progress.cancelled
                            ? lang('fetchCancelled')
                            : lang('fetchDone')}
                        {`: ${progress.done}/${progress.total}`}
                        {progress.missed > 0
                            ? `, ${progress.missed} ${lang('fetchMissed')}`
                            : ''}
                    </div>
                </PanelSectionRow>
            )}

            {/*
              A run with nothing to do used to render nothing at all, so the
              progress bar appeared and vanished and the button looked broken.
              Saying so is the difference between "it did not work" and "there
              was nothing to fetch".
            */}
            {!running && progress && progress.total === 0 && progress.ran && (
                <PanelSectionRow>
                    <div style={{ fontSize: '0.9em', opacity: 0.8 }}>
                        {lang('fetchNothingToDo')}
                    </div>
                </PanelSectionRow>
            )}

            {/*
              Reported separately and prominently, rather than folded into the
              miss count. A run that reached nothing is not a run that found
              nothing, and the user needs to know their cached times were left
              alone rather than wondering why their library emptied.
            */}
            {!running && progress && progress.unreachable > 0 && (
                <PanelSectionRow>
                    <div style={{ fontSize: '0.9em', color: '#ffb84d' }}>
                        {`${lang('fetchUnreachable')} (${
                            progress.unreachableDetail
                        }). ${lang('fetchUnreachableKept')}`}
                    </div>
                </PanelSectionRow>
            )}

            <PanelSectionRow>
                <ToggleField
                    label={lang('autoFetchNew')}
                    description={lang('autoFetchNewDesc')}
                    checked={autoFetch}
                    onChange={(enabled: boolean) => {
                        setAutoFetch(enabled);
                        void updateCache(autoFetchKey, enabled);
                    }}
                />
            </PanelSectionRow>

            <PanelSectionRow>
                <ButtonItem
                    layout="below"
                    description={lang('fetchAllDataDesc')}
                    onClick={() =>
                        running ? cancel() : void runFullBackfill(fetchNoCors)
                    }
                >
                    {running ? lang('fetchCancel') : lang('fetchAllData')}
                </ButtonItem>
            </PanelSectionRow>
        </PanelSection>
    );
};
