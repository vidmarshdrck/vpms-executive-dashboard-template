// Publish the fictional VAI workspace as an interactive GitHub Pages review.
// Its example records are never included in the production VHPMS entry point.
import { build } from 'esbuild'
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const base = process.env.VITE_BASE_PATH || '/vpms-executive-dashboard-template/'
const revision = process.env.GITHUB_SHA || String(Date.now())
const authEnv = { BASE_URL: base }
const output = new URL('../dist/vai-preview/', import.meta.url)
const assets = new URL('../dist/assets/', import.meta.url)
const stylesheet = (await readdir(assets)).find((name) => /^index-.*\.css$/.test(name))
if (!stylesheet) throw new Error('Build the application before the VAI preview.')

const bundle = await build({
  entryPoints: [new URL('./vai-workspace-harness.jsx', import.meta.url).pathname],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  define: { 'import.meta.env': JSON.stringify(authEnv) },
})

await mkdir(output, { recursive: true })
await writeFile(new URL('preview.js', output), bundle.outputFiles[0].contents)
await writeFile(new URL('index.html', output), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
    <title>VAI Deals · GitHub preview</title>
    <link rel="stylesheet" href="${join(base, 'assets', stylesheet)}?v=${revision}" />
  </head>
  <body>
    <div id="root"></div>
    <script defer src="./preview.js?v=${revision}"></script>
  </body>
</html>
`)
console.log('Built VAI preview at dist/vai-preview/')
