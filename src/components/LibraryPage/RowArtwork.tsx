import { useState } from 'react';
import { getAppArt } from '../../services/appArt';
import { ROW_ART_SIZE, RowArt } from '../../services/libraryView';

type RowArtworkProps = {
    appId: number;
    mode: RowArt;
};

/**
 * Steam's artwork at the start of a library row.
 *
 * A plain img with an onError rather than @decky/ui's SuspensefulImage, which
 * looks like the right component and is not: its error handler records the
 * failure but never clears its loading flag, so an image that fails to load is
 * stuck on a grey "Missing image" placeholder for good. Art that cannot be
 * fetched should leave a gap, not a permanent apology.
 *
 * The slot keeps its width either way. A list whose rows shift left and right
 * depending on which games happen to have art is harder to read than one with
 * an occasional blank, and reserving the space means late-arriving images do
 * not reflow the rows under the user's thumb.
 */
export const RowArtwork = ({ appId, mode }: RowArtworkProps) => {
    /*
      Which candidate is being shown, not whether one failed.

      Some of Steam's getters return a URL that exists but does not load, and
      stopping at the first failure meant a game whose good artwork sat behind
      one of those showed nothing -- which is what non-Steam games with custom
      art were hitting. Advancing on error walks past them.

      Keyed per row by React, and the list is stable for an appid, so the index
      cannot drift onto a different game's artwork.
    */
    const [attempt, setAttempt] = useState(0);

    if (mode === 'none') return null;

    const { width, height } = ROW_ART_SIZE[mode];
    const art = getAppArt(appId);

    /*
      The diagnostic mode. Reports what Steam said about this game rather than
      drawing anything: whether it is a shortcut, how many icon and capsule
      candidates came back, and the tail of the first capsule URL -- the tail
      because the useful part of these paths is the filename, and the start is
      the same boilerplate on every one.
    */
    if (mode === 'debug') {
        const first = art.capsuleUrls[0] ?? art.iconUrls[0] ?? '';
        const tail = first.length > 34 ? `...${first.slice(-34)}` : first;
        return (
            <div
                style={{
                    flex: `0 0 ${width}px`,
                    width,
                    fontSize: '0.7em',
                    fontFamily: 'monospace',
                    lineHeight: 1.25,
                    opacity: 0.85,
                    overflow: 'hidden',
                }}
            >
                <div>
                    {`${art.shortcut ? 'shortcut' : 'steam'} · icons ${
                        art.iconUrls.length
                    } · caps ${art.capsuleUrls.length}`}
                </div>
                <div style={{ wordBreak: 'break-all' }}>
                    {tail || 'no urls found'}
                </div>
            </div>
        );
    }

    const candidates = mode === 'capsule' ? art.capsuleUrls : art.iconUrls;
    const src = candidates[attempt] ?? null;

    return (
        <div
            style={{
                flex: `0 0 ${width}px`,
                width,
                height,
                borderRadius: 3,
                overflow: 'hidden',
                // Stands in for missing art, so the row still lines up.
                background: 'rgba(255, 255, 255, 0.06)',
            }}
        >
            {src && (
                <img
                    // Remounts on each attempt, so the browser retries rather
                    // than keeping the failed element's error state.
                    key={src}
                    src={src}
                    alt=""
                    width={width}
                    height={height}
                    onError={() => setAttempt((n) => n + 1)}
                    style={{
                        width: '100%',
                        height: '100%',
                        // Capsule art is not all exactly one ratio; cover crops
                        // rather than squashing, which reads better at this size.
                        objectFit: 'cover',
                        display: 'block',
                    }}
                />
            )}
        </div>
    );
};
