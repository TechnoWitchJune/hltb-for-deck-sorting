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
    const [failed, setFailed] = useState(false);

    if (mode === 'none') return null;

    const { width, height } = ROW_ART_SIZE[mode];
    const art = getAppArt(appId);
    const src = mode === 'capsule' ? art.capsuleUrl : art.iconUrl;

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
            {src && !failed && (
                <img
                    src={src}
                    alt=""
                    width={width}
                    height={height}
                    onError={() => setFailed(true)}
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
