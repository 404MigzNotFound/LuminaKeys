import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'

// The piano bank and separator have independent, immutable caches.
const paths = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => relative('dist', join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .filter(path => !path.startsWith('c5-') && !path.startsWith('stems-') && path !== 'sw.js')
const code = await readFile(new URL('./sw.js', import.meta.url), 'utf8')
const digest = bytes => createHash('sha256').update(bytes).digest('base64')
const shell = {}
for (const path of paths.sort()) {
  if (path !== 'index.html') shell[path] = digest(await readFile(join('dist', path)))
}

// Both halves of the handshake identify the same build, including worker-only
// changes. Strip the previous stamp so repeating the postbuild is idempotent.
const template = (await readFile('dist/index.html', 'utf8')).replace(/ data-lumina-release="[a-f0-9]+"/, '')
const revision = createHash('sha256').update(code).update(JSON.stringify(shell)).update(template).digest('hex').slice(0, 20)
const html = template.replace('<html ', '<html data-lumina-release="' + revision + '" ')
if (html === template) throw new Error('Missing Lumina HTML entry point')
shell['index.html'] = digest(html)
await writeFile('dist/index.html', html)
await writeFile('dist/sw.js', 'const revision = "' + revision + '", shell = ' + JSON.stringify(shell) + ';\n' + code)
