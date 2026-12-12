/**
 * A clock drawn as a filled disc with the hands cut out of it.
 *
 * Hand-drawn rather than taken from react-icons, which was the first attempt
 * and got it backwards: an icon-font glyph draws the outline and the hands in
 * the text colour and leaves the middle empty, so the colour setting tinted the
 * hands and the rim while the face stayed see-through. This is the other way
 * round, which is what was asked for and what the reference image is -- a solid
 * body in the chosen colour, with the hands as genuine holes showing whatever
 * is behind them.
 *
 * A mask is what makes the hands transparent. Drawing them in a background
 * colour would only work over a known, flat background, and this sits over
 * Steam's play bar and sometimes over artwork.
 */

/*
  Fixed id, which is safe here and would not be in general: the clock belongs to
  the play-bar strip, and exactly one of those exists on a game page. Namespaced
  so it cannot collide with Steam's own defs.
*/
const MASK_ID = 'hltb-clock-hands-cutout';

export const ClockIcon = () => (
    <svg
        /*
          Sized in em so the clock follows the font-size the stylesheet sets
          from the size setting, the same way an icon font would have.
        */
        width="1em"
        height="1em"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
        style={{ display: 'block', overflow: 'visible' }}
    >
        <defs>
            <mask id={MASK_ID}>
                {/* White keeps, black cuts. */}
                <circle cx="12" cy="12" r="11" fill="white" />
                <path
                    d="M12 6.2 V12 H16.6"
                    fill="none"
                    stroke="black"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </mask>
        </defs>
        <circle
            cx="12"
            cy="12"
            r="11"
            // currentColor, so the colour setting reaches it through the
            // stylesheet rather than being threaded in as a prop.
            fill="currentColor"
            mask={`url(#${MASK_ID})`}
        />
    </svg>
);
