/**
 * avatar-source · a Vite plugin that turns each standalone character page in /html into a mountable module.
 *
 * The HTML files stay the single source of truth: each still opens on its own in a browser, and it is the
 * file people download. At build time this plugin lifts the page's Three.js module out of the HTML and wraps
 * it in `boot(host)`, swapping the few spots where it talks to the window (size, resize, the render loop,
 * the clock) for a host the studio controls. Every swap is checked: if a character file drifts from the
 * shape the studio expects, the build fails and names the anchor that went missing.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { CATALOG } from '../src/avatar/catalog';

export type { CharacterId } from '../src/avatar/catalog';

/** Character id → its standalone page in /html. */
export const CHARACTER_SOURCES = Object.fromEntries(CATALOG.map(({ id, source }) => [id, source]));

const PREFIX = 'virtual:avatar/';
const RESOLVED = '\0' + PREFIX;
/** Where the untouched source page is served, for "Download HTML". */
const SOURCE_DIR = 'characters/source';

interface Rule {
  /** What the swap does, for the error message when its anchor is missing. */
  what: string;
  find: RegExp;
  replace: string;
  optional?: boolean;
}

// Order matters: the frame-clock rule must run before the generic clock rule, and
// document listeners before bare window listeners.
const RULES: Rule[] = [
  {
    what: 'frame clock, scaled by the speed control',
    find: /dt = Math\.min\(rawDt, 0\.1\), t = clock\.elapsedTime/g,
    replace: 'dt = Math.min(rawDt, 0.1) * host.speed, t = (host.t += dt)',
  },
  { what: 'scene time', find: /clock\.elapsedTime/g, replace: 'host.t' },
  {
    what: 'motion smoothing, scaled by the bounce control',
    find: /motion\[key\] \* CALM - smooth\[key\]/g,
    replace: 'motion[key] * CALM * host.bounce - smooth[key]',
  },
  { what: 'body turn toward the pointer', find: /pointerX \* 0\.28 - rig\.rotation\.y/g, replace: 'host.lean(pointerX) - rig.rotation.y' },
  { what: 'viewport width', find: /\binnerWidth\b/g, replace: 'host.w' },
  { what: 'viewport height', find: /\binnerHeight\b/g, replace: 'host.h' },
  { what: 'canvas placement', find: /document\.body\.prepend\(renderer\.domElement\)/g, replace: 'host.attach(renderer.domElement)' },
  { what: 'camera framing', find: /window\.framing\(\)/g, replace: 'host.framing()' },
  { what: 'document listeners', find: /document\.addEventListener\(/g, replace: 'host.onDoc(' },
  { what: 'window listeners', find: /(^|[^.\w])addEventListener\(/gm, replace: '$1host.on(' },
  { what: 'element lookups', find: /document\.getElementById\(/g, replace: 'host.byId(' },
  { what: 'render loop', find: /renderer\.setAnimationLoop\(/g, replace: 'host.loop(renderer, ' },
  { what: 'debug handle', find: /window\.avatar = /g, replace: 'host.avatar = ', optional: true },
  {
    what: 'background colour from the palette',
    find: /(const (?:C|LOOK) = \{[\s\S]*?)\bbg: '#[0-9a-fA-F]{3,8}'/,
    replace: '$1bg: host.bg',
  },
];

/** Globals the wrapped module may still touch once the rules have run. */
const ALLOWED_GLOBALS = /\bdocument\.(createElement|hidden)\b/;

/** The page function that starts and stops the second move, and the move it names. */
const MODES = { setSkating: 'skate', setWalking: 'walk', setFloating: 'float' } as const;

export interface AvatarMeta {
  /** World units the character needs vertically, and the minimum width, from the page's framing script. */
  tall: number;
  wide: number;
  /** Pipo's trot uses the same setWalking hook as the walking characters. */
  mode: (typeof MODES)[keyof typeof MODES];
}

function fail(name: string, message: string): never {
  throw new Error(`[avatar-source] ${name}: ${message}`);
}

/** The markup of the page's own controls. The module wires listeners to it, so it has to exist (detached). */
function extractUi(html: string, name: string): string {
  const open = /<div id="(ui|spots)"/.exec(html);
  if (!open) fail(name, 'no <div id="ui"> or <div id="spots"> with the emotion buttons');
  let depth = 0;
  const tag = /<\/?div\b/g;
  tag.lastIndex = open.index;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    depth += m[0] === '<div' ? 1 : -1;
    if (depth === 0) return html.slice(open.index, html.indexOf('>', m.index) + 1);
  }
  fail(name, `the #${open[1]} block never closes`);
}

/** World units the character needs: TALL vertically, and the minimum width WIDE, from the page's framing script. */
export function readFraming(html: string, name: string): { tall: number; wide: number } {
  const framing = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? fail(name, 'no framing <script>');
  const tallVar = /window\.TALL = ([\d.]+)/.exec(framing)?.[1];
  const fit = /Math\.max\((TALL|[\d.]+) \* h \/ free, ([\d.]+) \* h \/ w\)/.exec(framing);
  if (!fit) fail(name, 'framing script has no "Math.max(TALL * h / free, WIDE * h / w)"');
  const tall = Number(fit[1] === 'TALL' ? tallVar : fit[1]);
  if (!Number.isFinite(tall)) fail(name, 'framing uses TALL but never sets window.TALL');
  return { tall, wide: Number(fit[2]) };
}

function extractMeta(html: string, body: string, name: string): { meta: AvatarMeta; modeFn: string } {
  const fns = Object.keys(MODES) as Array<keyof typeof MODES>;
  const modeFn = fns.find((fn) => body.includes(`function ${fn}(`)) ?? fail(name, `no ${fns.join('(), ')}()`);
  return { meta: { ...readFraming(html, name), mode: MODES[modeFn] }, modeFn };
}

/** Pure transform from a character page to an ES module exporting `meta`, `ui` and `boot(host)`. */
export function transformAvatarSource(html: string, name: string): string {
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? fail(name, 'no <script type="module">');
  const imports: string[] = [];
  let body = script.replace(/^import [^;]+;\s*$/gm, (line) => {
    imports.push(line.trim());
    return '';
  });
  if (!imports.some((l) => /from 'three'/.test(l))) fail(name, "the module does not import 'three'");
  if (/\bhost\b/.test(body)) fail(name, 'the module already uses the name "host"');

  for (const rule of RULES) {
    rule.find.lastIndex = 0;
    if (!rule.find.test(body)) {
      if (rule.optional) continue;
      fail(name, `missing anchor for ${rule.what} (${rule.find})`);
    }
    rule.find.lastIndex = 0;
    body = body.replace(rule.find, rule.replace);
  }

  const leftovers = body.match(/\b(window|document)\.\w+/g)?.filter((g) => !ALLOWED_GLOBALS.test(g));
  if (leftovers?.length) fail(name, `unhandled globals after wrapping: ${[...new Set(leftovers)].join(', ')}`);

  const { meta, modeFn } = extractMeta(html, body, name);
  for (const handle of ['renderer', 'scene', 'camera', 'controls', 'buttons', 'setEmotion', 'setDancing']) {
    if (!new RegExp(`\\b(const|let|function) ${handle}\\b`).test(body)) fail(name, `no top-level "${handle}" to hand to the studio`);
  }

  return [
    `// Generated from html/${name} by vite/avatar-source.ts. Edit the HTML file, not this.`,
    ...imports,
    `export const meta = ${JSON.stringify(meta)};`,
    `export const ui = ${JSON.stringify(extractUi(html, name))};`,
    'export function boot(host) {',
    body,
    `host.api = { setEmotion, setMode: ${modeFn}, setDancing, renderer, scene, camera, controls, buttons };`,
    '}',
    '',
  ].join('\n');
}

// A separate module keeps the editor's manual clock and pose controls out of
// the public character, including the HTML download.
export function transformPuppetSource(html: string, name: string): string {
  const character = CATALOG.find(c => c.source === name) ?? fail(name, 'unknown puppet');
  const { id, moveLabel } = character;
  let source = transformAvatarSource(html, name) +
    `export const id = '${id}', name = '${character.name}', moveLabel = '${moveLabel}';`;
  const edit = (anchor: string, replacement: string) => {
    if (!source.includes(anchor)) fail(name, `missing puppet anchor: ${anchor}`);
    source = source.replace(anchor, replacement);
  };
  function replaceUntil(start: string, end: string, replacement: string) {
    const from = source.indexOf(start), to = source.indexOf(end, from);
    if (from < 0 || to < 0) fail(name, `missing puppet section: ${start} … ${end}`);
    source = source.slice(0, from) + replacement + source.slice(to);
  }
  if (id === 'pig' || id === 'dog') {
    source = `import { ${id}Rig } from '/src/avatar/puppet/softRig.ts';\n` + source;
  }
  if (id === 'pig') {
    edit('host.loop(renderer, () => {', 'function tick() {');
    edit("host.byId('poster')?.classList.add('gone');\n});", "host.byId('poster')?.classList.add('gone');\n}\nhost.loop(renderer, tick);");
  }
  edit('function tick() {', 'function tick(sample = false) {');
  if (id !== 'astronaut' && id !== 'bolt') {
    adaptPuppet(id, edit, replaceUntil);
    return source;
  }
  edit('km = 1 - Math.exp(-dt * 22)', 'km = sample ? 1 : 0');
  edit('const breathe =', 'if (sample) { const breathe =');
  edit('rig.updateMatrixWorld(true);', 'return; } rig.updateMatrixWorld(true);');
  edit('const dy = LOOK_Y + CAM_LIFT * f - controls.target.y;', 'const dy = 0;');
  edit('bodyShadow.scale.setScalar(1 - air * 0.25);', `
    bodyShadow.position.set(rig.position.x, 0.004, rig.position.z);
    bodyShadow.scale.setScalar(rig.scale.x * (1 - air * 0.25));`);
  edit('host.loop(renderer, tick);', `
    quality.locked = true;
    host.model = {
      rig, hips, chest, head, arms, legs, fit,
      draw(emotion, sample, phase, lift = 0) {
        setEmotion(emotion);
        Object.assign(cur, NEUTRAL, POSES[emotion]);
        Object.assign(smooth, MOTION0);
        own = emotion ? 1 : 0;
        fly.lift = sample === 'float' ? 1 : lift / FLOAT_Y;
        dance.w = sample === 'dance' ? 1 : 0;
        dance.phase = phase;
        host.t = phase / TEMPO;
        tick(Boolean(sample));
      },
      ${id === 'astronaut' ? `dispose() {
        for (const pass of composer.passes) pass.dispose();
        composer.dispose();
      }` : ''}
    };`);
  return source;
}

// Pose sampling runs the original motion curves once. Subsequent draws only
// update the expression, skin and lighting, leaving edited joints untouched.
function adaptPuppet(id: string, edit: (anchor: string, replacement: string) => void,
  replaceUntil: (start: string, end: string, replacement: string) => void) {
  if (id === 'dog') {
    edit('const leg = legs[(x<0 ? 0 : 2) + (z>-5.5 ? 0 : 1)];', 'const index = (x<0 ? 0 : 2) + (z>-5.5 ? 0 : 1);');
    edit('target.set(x,y,z).applyMatrix4(leg.matrix);', 'puppet.deform(target.set(x,y,z), index);');
    edit('(1-Math.exp(-28*dt))', '(sample ? 1 : 0)');
    edit('body.position.set(smooth.sway, 25+rise+height, -6);', 'if (sample) {');
    edit('const wag = Math.tanh', '} const wag = Math.tanh');
    edit('for (const { side, front, x, z, matrix, contact } of legs) {', 'if (sample) for (const paw of legs) { const { side, front } = paw;');
    replaceUntil('    const shoulder = 26', '  flexSkin();', `
      puppet.step(paw, lift, reach);
    }
    if (sample) return;
    shade.visible = !scene.overrideMaterial;
    puppet.update(!!scene.overrideMaterial);
    `);
    edit('host.loop(renderer, tick);', `
      const puppet = dogRig(rig, body, neck, head, legs);
      host.model = { ...puppet, fit,
        draw(emotion, sample, progress) {
          host.t = progress * 2 * PI / 5.8;
          phase = progress * 2 * PI;
          jumpAt = -1;
          setEmotion(emotion);
          Object.assign(pose, neutral, poses[emotion]);
          for (const key in smooth) smooth[key] = 0;
          mode = sample === 'trot' ? 'walk' : sample;
          tick(Boolean(sample));
        }
      };`);
    return;
  }

  edit('km = 1 - Math.exp(-dt * 22)', 'km = sample ? 1 : 0');
  edit('rig.position.y = y;', 'if (sample) { rig.position.y = y;');
  const pig = id === 'pig', bear = id === 'bear';
  const move = bear ? 'skate' : 'walk';
  if (pig) {
    edit('  shared.uBounce.value +=', '  } shared.uBounce.value +=');
    edit('  for (const a of arms) {', '  if (sample) for (const a of arms) {');
    edit('  for (const f of feet) {', '  if (sample) for (const f of feet) {');
    edit(`    f.hinge.position.set(f.sx * HEEL.x, HEEL.y + w * LIFT * F.y, HEEL.z + w * stride * F.z);
    f.hinge.rotation.x = -(f.sx > 0 ? smooth.footR : smooth.footL) + 0.3 * w * F.pitch;`,
      '    puppet.step(f.sx, w * LIFT * F.y, w * stride * F.z, -(f.sx > 0 ? smooth.footR : smooth.footL) + 0.3 * w * F.pitch);');
    edit('  // blink', '  if (sample) { upper.position.set(0, HIP, 0); upper.scale.setScalar(1); return; } puppet.update();\n  // blink');
    edit('shadow.scale.setScalar(1 - air * 0.3);', 'shadow.position.set(rig.position.x, -0.03, rig.position.z); shadow.scale.setScalar(rig.scale.x);');
  } else {
    // Use the editor's positive knee angle convention so pinning never flips a shoe.
    edit('_y.copy(_u).negate();', 'if (facing) _ax.negate(); _y.copy(_u).negate();');
    edit('  // follow-through:', `    hips.position.copy(hips.pivot);
      chest.scale.setScalar(1);
      return;
    }
    const chestLean = chest.rotation.z;
    // follow-through:`);
    edit('bodyShadow.position.x = rig.position.x + sway * 0.6;', `
      bodyShadow.position.set(rig.position.x, 0.004, rig.position.z);
      bodyShadow.scale.setScalar(rig.scale.x);`);
    if (bear) {
      edit('const dy = lerp(LOOK_Y, TALK_Y, tw) - controls.target.y;', 'const dy = 0;');
      replaceUntil('  // pom-pom: a weight', '  // face', '');
    } else {
      replaceUntil('  if (!eyes.next &&', '  const open = s =>', '  eyes.shown = want; const gate = 1, shut = 0;\n');
      const garment = id === 'cat' ? 'jeans' : 'pants';
      edit('  // shadows', `  // Follow the manually posed ankle, even when stretched.
        for (const l of legs) {
          const dir = hips.bind.worldToLocal(l.end.getWorldPosition(_a)).sub(l.upper.position);
          l.${garment}.scale.y = Math.max(0.72, dir.length() / (LEG1 + LEG2));
          l.${garment}.quaternion.setFromUnitVectors(DOWN, dir.normalize());
        }
        // shadows`);
      if (id === 'cat') edit('l.out = 0;', 'l.out = 1;');
    }
  }
  edit('host.loop(renderer, tick);', `
    quality.locked = true;
    ${pig ? 'const puppet = pigRig(rig, upper, torso, arms, feet);' : ''}
    ${bear ? 'ice.visible = false;' : ''}
    host.model = {
      ${pig ? '...puppet' : 'rig, hips, chest, head, arms, legs'}, fit,
      draw(emotion, sample, phase) {
        host.t = phase;
        POGO.t = -1;
        setEmotion(emotion);
        enteredAt = host.t;
        Object.assign(cur, NEUTRAL, POSES[emotion]);
        for (const key in smooth) smooth[key] = 0;
        ${move}.w = sample === '${move}' ? 1 : 0;
        dance.w = sample === 'dance' ? 1 : 0;
        ${move}.phase = dance.phase = phase;
        tick(Boolean(sample));
      }
    };`);
}

export function avatarSource(options: { dir: string }): Plugin {
  const fileOf = (id: string) => {
    const file = CHARACTER_SOURCES[id];
    return file ? path.join(options.dir, file) : null;
  };

  return {
    name: 'avatar-source',
    resolveId(id) {
      return id.startsWith(PREFIX) ? '\0' + id : null;
    },
    load(id) {
      if (!id.startsWith(RESOLVED)) return null;
      const name = id.slice(RESOLVED.length);
      // The framing of every character, without their 3D code: the poster needs it before a character loads.
      if (name === 'framing') {
        const framing = Object.fromEntries(Object.keys(CHARACTER_SOURCES).map((key) => {
          const file = fileOf(key)!;
          this.addWatchFile(file);
          const { tall, wide } = readFraming(fs.readFileSync(file, 'utf8'), path.basename(file));
          return [key, { tall, wide }];
        }));
        return `export default ${JSON.stringify(framing)};`;
      }
      const puppet = name.startsWith('puppet-');
      const file = fileOf(puppet ? name.slice('puppet-'.length) : name) ?? fail(name, `unknown character; known: ${Object.keys(CHARACTER_SOURCES).join(', ')}`);
      this.addWatchFile(file);
      const transform = puppet ? transformPuppetSource : transformAvatarSource;
      return transform(fs.readFileSync(file, 'utf8'), path.basename(file));
    },
    // "Download HTML" hands out the untouched page: served from /html in dev, copied into the build.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = new RegExp(`^/${SOURCE_DIR}/(\\w+)\\.html$`).exec(req.url?.split('?')[0] ?? '');
        const file = m && fileOf(m[1]);
        if (!file) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const id of Object.keys(CHARACTER_SOURCES)) {
        this.emitFile({ type: 'asset', fileName: `${SOURCE_DIR}/${id}.html`, source: fs.readFileSync(fileOf(id)!) });
      }
    },
  };
}
