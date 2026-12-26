// Bundles src/ into one self-contained index.html.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2020', write: false, legalComments: 'inline' });
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replace('/*BUNDLE*/', () => js);
writeFileSync('index.html', html);
const v = createHash('sha256').update(html).digest('hex').slice(0, 10);
writeFileSync('sw.js', readFileSync('src/sw.js', 'utf8').replace('__VERSION__', v));
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB, version ${v}`);
