import { copyFile, mkdir } from 'node:fs/promises'
import { symbols } from './lib/core.js'

for (const dir of ['vendor', 'coins']) await mkdir('public/' + dir, { recursive: true })
await copyFile(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'public/vendor/inter.woff2',
)
await copyFile(
  'node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js',
  'public/vendor/charts.js',
)
await copyFile('node_modules/lucide-static/sprite.svg', 'public/vendor/icons.svg')
for (const asset of symbols) {
  const name = asset.toLowerCase() + '.svg'
  await copyFile('node_modules/cryptocurrency-icons/svg/color/' + name, 'public/coins/' + name)
}
