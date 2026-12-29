import { readFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import type { Plugin } from 'vite';
import { CATALOG } from '../src/avatar/catalog';
import { transformPuppetSource } from './avatar-source';

// Both the editor and the downloaded component load only the selected sculpt.
export function playerSource(): Plugin {
  const library = 'virtual:puppet-library';
  const prefix = 'virtual:puppet-player-source/';
  return {
    name: 'puppet-player-source',
    resolveId(id) { return id === library || id.startsWith(prefix) ? '\0' + id : null; },
    async load(source) {
      if (source === '\0' + library) {
        return 'export const puppets = {' + CATALOG.map(({ id }) => `
          ${id}: {
            model: () => import('virtual:avatar/puppet-${id}'),
            player: () => import('${prefix}${id}'),
          }`).join(',') + '}';
      }
      if (!source.startsWith('\0' + prefix)) return null;
      const character = CATALOG.find(c => source === '\0' + prefix + c.id)!;
      const file = path.resolve('html', character.source);
      this.addWatchFile(file);
      const result = await build({
        stdin: {
          resolveDir: process.cwd(), loader: 'jsx',
          contents: `import { PuppetPlayer } from './src/components/organisms/PuppetPlayer/PuppetPlayer';
            import * as puppet from 'virtual:avatar/puppet-${character.id}';
            export default function ${character.name}Guide(props) {
              return <PuppetPlayer {...props} puppet={puppet} clip={__clip} />;
            }`,
        },
        bundle: true, format: 'esm', jsx: 'automatic', target: 'es2022', write: false, metafile: true,
        external: ['react', 'three'],
        plugins: [{
          name: 'puppet',
          setup(builder) {
            builder.onResolve({ filter: /^virtual:avatar\/puppet-/ }, () => ({ path: character.id, namespace: 'puppet' }));
            builder.onLoad({ filter: /.*/, namespace: 'puppet' }, () => ({
              contents: transformPuppetSource(readFileSync(file, 'utf8'), character.source),
              resolveDir: process.cwd(),
            }));
            builder.onResolve({ filter: /^\/src\/avatar\/puppet\// }, args => ({ path: path.join(process.cwd(), args.path) }));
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
