import { readFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import type { Plugin } from 'vite';
import { CHARACTER_SOURCES, transformPuppetSource } from './avatar-source';

// Bundle the very same player used in the preview. The portfolio supplies React and Three.
export function playerSource(): Plugin {
  const id = 'virtual:puppet-player-source';
  return {
    name: 'puppet-player-source',
    resolveId(source) { return source === id ? '\0' + id : null; },
    async load(source) {
      if (source !== '\0' + id) return null;
      const astro = path.resolve('html', CHARACTER_SOURCES.astronaut);
      this.addWatchFile(astro);
      const result = await build({
        stdin: {
          resolveDir: process.cwd(), loader: 'jsx',
          contents: `import { PuppetPlayer } from './src/components/organisms/PuppetPlayer/PuppetPlayer';
            export default function AstroGuide(props) {
              return <PuppetPlayer {...props} clip={__astroClip} />;
            }`,
        },
        bundle: true, format: 'esm', jsx: 'automatic', target: 'es2022', write: false, metafile: true,
        external: ['react', 'three'],
        plugins: [{
          name: 'astro',
          setup(builder) {
            builder.onResolve({ filter: /^virtual:avatar\/puppet-astro$/ }, () => ({ path: 'astro', namespace: 'puppet' }));
            builder.onLoad({ filter: /.*/, namespace: 'puppet' }, () => ({
              contents: transformPuppetSource(readFileSync(astro, 'utf8'), path.basename(astro)),
            }));
          },
        }],
      });
      for (const file of Object.keys(result.metafile.inputs)) {
        if (file.startsWith('src/')) this.addWatchFile(path.resolve(file));
      }
      return 'export default ' + JSON.stringify(result.outputFiles[0].text);
    },
  };
}
