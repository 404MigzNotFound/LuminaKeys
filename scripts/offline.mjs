import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// Version the shell and the model together. The sample bank has its own
// immutable path so a UI update doesn't download all the audio again.
const assets = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => (entry.parentPath + '/' + entry.name).replaceAll('\\', '/').split('dist/').pop())
  .filter(path => !path.startsWith('c5-') && !path.startsWith('stems-') && path !== 'sw.js')
const code = await readFile('scripts/sw.js', 'utf8')
const hash = createHash('sha256').update(code)
for (const asset of assets.sort()) hash.update(await readFile('dist/' + asset))
await writeFile('dist/sw.js', 'const revision = "' + hash.digest('hex').slice(0, 16) +
  '", shell = ' + JSON.stringify(assets) + ';\n' + code)
