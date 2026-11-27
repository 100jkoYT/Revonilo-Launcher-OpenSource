import { build } from 'esbuild'
import { rename } from 'node:fs/promises'
for (const name of ['main', 'preload']) {
  const output = `out/desktop/${name}.js`
  const temporary = `out/desktop/${name}.protected.js`
  await build({
    entryPoints: [output],
    outfile: temporary,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    external: ['electron', 'electron-updater'],
    minify: true,
    legalComments: 'none',
  })
  await rename(temporary, output)
}
