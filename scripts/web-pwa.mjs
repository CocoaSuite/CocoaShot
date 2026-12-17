import { readdir, readFile, writeFile, copyFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

await copyFile('build/icon.png', 'dist/apple-touch-icon.png')
// Match the exact installed ONNX Runtime version. Local runtime binaries work offline.
await mkdir('dist/ort', { recursive: true })
for (const file of await readdir('node_modules/onnxruntime-web/dist')) {
  if (/^ort-wasm-simd-threaded(?:\.jsep)?\.(?:wasm|mjs)$/.test(file)) await copyFile('node_modules/onnxruntime-web/dist/'+file,'dist/ort/'+file)
}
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
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', event => event.waitUntil((async () => {
  const previous = (await caches.keys()).filter(k => k.startsWith('cocoashot-web-') && k !== CACHE)
  // Retain the last build for older open editor tabs and their lazy-loaded chunks.
  await Promise.all(previous.slice(0,-1).map(k => caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return
  if (req.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(cache => cache.match('./index.html')).then(hit => hit || fetch(req)))
    return
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const hit = await cache.match(req)
    if (hit) return hit
    // Old editor tabs may still need assets belonging to the prior build.
    if (new URL(req.url).pathname.includes('/assets/')) {
      const previous = (await caches.keys()).filter(k => k.startsWith('cocoashot-web-') && k !== CACHE).reverse()
      for (const k of previous) {
        const old = await (await caches.open(k)).match(req)
        if (old) return old
      }
    }
    return fetch(req)
  })())
})
`
await writeFile('dist/sw.js', sw)
console.log('Offline cache:', cache, files.length, 'files')
