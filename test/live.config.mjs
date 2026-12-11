/*
  Bundles the HLTB client for node so a real lookup can be run against the live
  site.

      npm run test:live

  Companion to matcher.config.mjs. hltbClient takes its fetch as an argument and
  imports nothing from Decky, so it bundles for node unchanged -- which is the
  reason it was written that way.
*/

import typescript from '@rollup/plugin-typescript';
import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';

export default {
    input: 'src/services/hltbClient.ts',
    output: {
        file: 'test/build/hltbclient.cjs',
        format: 'cjs',
        exports: 'named',
        sourcemap: false,
    },
    plugins: [
        nodeResolve({ browser: false }),
        commonjs(),
        typescript({
            tsconfig: false,
            target: 'es2020',
            module: 'esnext',
            moduleResolution: 'node',
            strict: true,
            esModuleInterop: true,
            allowSyntheticDefaultImports: true,
            skipLibCheck: true,
            include: ['src/services/**/*.ts'],
        }),
    ],
};
