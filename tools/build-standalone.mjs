import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const res = await build({
  entryPoints: [path.join(root, 'client/js/main.js')], bundle: true, minify: true, format: 'esm', write: false, target: 'es2022',
  plugins: [{ name: 'alias', setup(b) {
    b.onResolve({ filter: /^\/shared\// }, (a) => ({ path: path.join(root, a.path) }));
    b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(root, 'node_modules/three/build/three.module.js') }));
    b.onResolve({ filter: /\/db\.js$/ }, (a) => (a.importer.includes('/server/') ? { path: path.join(root, 'client/js/db-local.js') } : null));
  } }],
});
const js = res.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
let html = fs.readFileSync(path.join(root, 'client/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'client/style.css'), 'utf8');
html = html.replace(/<script type="importmap">.*?<\/script>/s, '')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace('<title>BlockDuels – Minecraft-Style 1v1 PvP</title>', '<title>BlockDuels – Minecraft-Style 1v1 PvP</title>\n<meta name="claude:search" content="BlockDuels is a 3D voxel PvP duel game in the style of Minecraft. You fight a bot in first person with eight modes such as NoDebuff, Crystal PvP, Sumo and Boxing on floating sky arenas. Blocky textures, hotbar, hearts and hunger bars, ELO profile. Also known as a Minecraft PvP practice arena.">')
  .replace('<script type="module" src="js/main.js"></script>', () => `<script>window.__LOCAL__=true</script><script type="module">${js}</script>`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/standalone.html'), html);
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('size KB', Math.round(html.length / 1024));
