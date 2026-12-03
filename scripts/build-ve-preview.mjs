// Publish the existing screenshot harness as an interactive GitHub Pages review.
// Its example records are never included in the production VHPMS entry point.
import { build } from 'esbuild'
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const base = process.env.VITE_BASE_PATH || '/vpms-executive-dashboard-template/'
const output = new URL('../dist/ve-preview/', import.meta.url)
const assets = new URL('../dist/assets/', import.meta.url)
const stylesheet = (await readdir(assets)).find((name) => /^index-.*\.css$/.test(name))
if (!stylesheet) throw new Error('Build the application before the VE preview.')

const bundle = await build({
  entryPoints: [new URL('./ve-workspace-harness.jsx', import.meta.url).pathname],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{}' },
})

await mkdir(output, { recursive: true })
await writeFile(new URL('preview.js', output), bundle.outputFiles[0].contents)
await writeFile(new URL('index.html', output), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>VE dashboard · GitHub preview</title>
    <link rel="stylesheet" href="${join(base, 'assets', stylesheet)}" />
    <style>.ve-preview-notice{position:fixed;z-index:9999;right:16px;bottom:16px;max-width:280px;padding:10px 14px;border-radius:10px;background:#123a75;color:white;font:600 13px/1.4 system-ui;box-shadow:0 6px 24px #0003}</style>
  </head>
  <body>
    <div id="root"></div>
    <div class="ve-preview-notice" role="note">GitHub preview · example data · no changes are saved</div>
    <script defer src="./preview.js"></script>
  </body>
</html>
`)
console.log('Built VE preview at dist/ve-preview/')
