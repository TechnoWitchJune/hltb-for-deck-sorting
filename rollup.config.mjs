/*
  Decky's own rollup preset, used unmodified on purpose.

  It is what makes this plugin loadable, and the reasons are worth stating
  because three earlier hand-rolled configs each failed on a live client:

    - `@decky/ui` is left external and mapped to the loader's `DFL` global.
      Bundling a copy of it instead means every plugin runs its own pass over
      every webpack module in SteamUI looking for Steam's internal components.
      decky-frontend-lib 3.25.0's unguarded version of that walk killed the
      Steam client outright on install. The loader does the walk once, before
      any plugin loads, and shares the result.

    - `react/jsx-runtime` is mapped to the loader's `SP_JSX` global. Bundling
      React's own CommonJS jsx-runtime throws while it initialises, because
      rollup's interop hands it `SP_REACT.default`, which carries no
      `__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED`.

    - the output is a real ES module, which is the half of the fix that lives
      in package.json: see the note on "type" there. SP_JSX and DFL exist only
      on the module path, so this config and that field only work together.

  Nothing here is overridden. If something needs changing, prefer changing the
  source, and check `node_modules/@decky/rollup/src/index.js` first.
*/
import deckyPlugin from '@decky/rollup';

export default deckyPlugin();
