// 🪚 Furniture designs (designs/<id>/design.json) from the terminal.
//   npm run -s design -- list
//   npm run -s design -- bom <id>                       cut list, sheets, shopping list, checks (text)
//   npm run -s design -- snap <id> [--tab parts|cut|shop|steps|checks] [--state bed] [--part <partId> [--alone]] [--step 3] [--explode 0.6] [--cam yaw,pitch] [--ui] [--size 1280x800] [--out f.png]
//   npm run -s design -- parts <id> [--size 640x440]    one picture per part (alone, with sizes) → .snaps/design/<id>/<part>.png
//   npm run -s design -- partsfile <id>                 write designs/<id>/parts.md (every component: size + where; a test keeps it current)
// Renders use the running dev server on :5180 (or start one on :5181), headless, like `npm run snap`.
import fs from 'node:fs';
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Page } from 'playwright';
import { loadBundleFromDisk, ROOT } from './load-files';
import { computeDesign } from '../src/model/design/registry';
import { cutList, sheetLayouts, shoppingList, timberLengths } from '../src/model/design/bom';
import { partsFile } from '../src/model/design/partsFile';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--tab', '--state', '--part', '--step', '--explode', '--cam', '--size', '--out'];
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const [cmd, id] = positional;
const r1 = (v: number) => Math.round(v * 10) / 10;

const bundle = loadBundleFromDisk();
const designs = bundle.designs;
const usage = () => {
  console.log('usage: npm run -s design -- list | bom <id> | partsfile <id> | snap <id> [--state s] [--part p [--alone]] [--step n] [--explode 0..1] [--cam yaw,pitch] [--ui] | parts <id>');
  process.exit(1);
};
if (!cmd) usage();
if (cmd === 'list') {
  for (const d of Object.values(designs)) console.log(`${d.id}  ${d.name}  (${d.generator})${d.usedIn.length ? `  used in ${d.usedIn.map((u) => `${u.version}:${u.item}`).join(', ')}` : ''}`);
  process.exit(0);
}
const file = id ? designs[id] : undefined;
if (!file) {
  console.error(`unknown design "${id ?? ''}" (have: ${Object.keys(designs).join(', ') || 'none'})`);
  process.exit(1);
}
const design = computeDesign(file);

if (cmd === 'partsfile') {
  const out = path.join(ROOT, 'designs', file.id, 'parts.md');
  fs.writeFileSync(out, partsFile(design, file.name));
  console.log(out);
  process.exit(0);
}
if (cmd === 'bom') {
  console.log(`# ${file.name}\n`);
  console.log('## Checks');
  for (const c of design.checks) console.log(`${c.ok ? '✅' : '⚠️ '} ${c.text}`);
  console.log('\n## Cut list (cm, length × width × thickness)');
  let stock = '';
  for (const l of cutList(design)) {
    if (l.stock.id !== stock) console.log(`\n${(stock = l.stock.id) && l.stock.name}`);
    console.log(`  ${String(l.qty).padStart(2)} × ${l.cut.map(r1).join(' × ').padEnd(22)} ${l.names.join(', ')}`);
  }
  for (const s of design.stock.filter((x) => x.kind === 'sheet')) {
    const sheets = sheetLayouts(design, s.id);
    if (sheets.length) console.log(`\n${s.name}: ${sheets.length} sheets (${sheets.map((x) => `${Math.round((x.used / (x.size[0] * x.size[1])) * 100)}%`).join(', ')} used)`);
  }
  for (const s of design.stock.filter((x) => x.kind === 'timber')) {
    const t = timberLengths(design, s.id);
    if (t.lengths) console.log(`${s.name}: ${t.lengths} × ${s.length} cm (${t.bars.map((b) => b.map(r1).join(' + ')).join(' | ')})`);
  }
  console.log('\n## Shopping list');
  let section = '';
  for (const l of shoppingList(design)) {
    if (l.section !== section) console.log(`\n${(section = l.section)}`);
    console.log(`  ${l.qty.padEnd(14)} ${l.name}${l.spec ? `  (${l.spec})` : ''}${l.note ? `  - ${l.note}` : ''}`);
  }
  process.exit(0);
}
if (cmd !== 'snap' && cmd !== 'parts') usage();

async function reachable(url: string) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}
let server: ViteDevServer | undefined;
let base = 'http://localhost:5180/';
if (!(await reachable(`${base}api/bundle`))) {
  server = await createServer({ root: ROOT, server: { port: 5181, strictPort: true }, logLevel: 'error' });
  await server.listen();
  base = 'http://localhost:5181/';
}

const [w, h] = (flag('size') ?? (cmd === 'parts' ? '640x440' : '1280x800')).split('x').map(Number);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors: string[] = [];

async function shoot(page: Page, q: URLSearchParams, out: string) {
  await page.goto(`${base}?${q}`);
  await page.waitForFunction(() => window.__designReady === true, null, { timeout: 60000 });
  await page.waitForFunction(() => !(window as { __loading?: boolean }).__loading, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  console.log(out);
}

try {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const common = () => {
    const q = new URLSearchParams({ workshop: file.id, noreport: '1' });
    if (!args.includes('--ui')) q.set('wclean', '1');
    if (flag('cam')) q.set('wcam', flag('cam')!);
    return q;
  };
  if (cmd === 'snap') {
    const q = common();
    if (flag('state')) q.set('wstate', flag('state')!);
    if (flag('part')) q.set('part', flag('part')!);
    if (args.includes('--alone')) q.set('alone', '1');
    if (flag('tab')) q.set('wtab', flag('tab')!);
    if (flag('step')) q.set('step', flag('step')!);
    if (flag('explode')) q.set('explode', flag('explode')!);
    const name = [file.id, flag('state'), flag('part'), flag('step') && `step${flag('step')}`, flag('explode') && 'exploded'].filter(Boolean).join('-');
    await shoot(page, q, flag('out') ?? path.join(ROOT, '.snaps', 'design', `${name}.png`));
  } else {
    for (const p of design.parts.filter((x) => x.bom !== false && x.geometry)) {
      const q = common();
      q.set('part', p.id);
      q.set('alone', '1');
      await shoot(page, q, path.join(ROOT, '.snaps', 'design', file.id, `${p.id}.png`));
    }
  }
  if (errors.length) console.log(`page errors:\n${[...new Set(errors)].join('\n')}`);
} finally {
  await browser.close();
  await server?.close();
}
