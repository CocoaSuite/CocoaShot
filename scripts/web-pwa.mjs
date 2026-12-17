import { readdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

await copyFile('build/icon.png', 'dist/apple-touch-icon.png')
async function walk(dir, base = '') {
  const result = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = base + entry.name
    if (entry.isDirectory()) result.push(...await walk(join(dir, entry.name), rel + '/'))
    else if (rel !== 'sw.js') result.push(rel)
  }
  return result
}
const files = (await walk('dist')).sort()
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(await readFile(join('dist', file)))
const cache = 'cocoashot-web-' + hash.digest('hex').slice(0, 16)
const sw = `
const CACHE = ${JSON.stringify(cache)}
const FILES = ${JSON.stringify(files.map(file => './' + file))}
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES))))
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cocoashot-web-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return
  if (req.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(cache => cache.match('./index.html')).then(hit => hit || fetch(req)))
    return
  }
  event.respondWith(caches.open(CACHE).then(cache => cache.match(req)).then(hit => hit || fetch(req)))
})
`
await writeFile('dist/sw.js', sw)
console.log('Offline cache:', cache, files.length, 'files')
