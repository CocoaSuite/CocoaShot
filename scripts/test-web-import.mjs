import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { webkit, chromium } from 'playwright'
const port = 5190
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'inherit' })
const url = 'http://127.0.0.1:' + port + '/'
try {
  for (let i=0;;i++) {
    try { if ((await fetch(url)).ok) break } catch {}
    if (i===100) throw Error('Preview did not start')
    await new Promise(r=>setTimeout(r,200))
  }
  for (const [name, engine] of [['WebKit',webkit],['Chromium',chromium]]) {
    const browser = await engine.launch({ headless:true })
    try {
      const context = await browser.newContext({ viewport:{width:1180,height:820}, hasTouch:true })
      const page = await context.newPage()
      // Exercise the real picker plus HTMLImageElement fallback even on browsers whose bitmap API works.
      await page.addInitScript(() => { localStorage.setItem('cocoashot.settings','{}'); window.createImageBitmap = async () => { throw Error('Simulated bitmap rejection') } })
      await page.goto(url)
      await page.waitForFunction(()=>window.cocoashot)
      const png = await page.evaluate(() => {
        const c=document.createElement('canvas');c.width=16;c.height=12
        const x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,16,12)
        return c.toDataURL('image/png').split(',')[1]
      })
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'),page.locator('.start button').filter({hasText:'Open image'}).click()])
      assert.equal(await page.locator('input[type=file]').count(),1)
      await chooser.setFiles({ name:'photo.png', mimeType:'image/png', buffer:Buffer.from(png,'base64') })
      await page.waitForFunction(()=>window.cocoashot.doc?.w===16 && window.cocoashot.doc?.h===12)
      assert.equal(await page.locator('input[type=file]').count(),0)
      assert.equal(await page.evaluate(()=>window.cocoashot.doc.name),'photo')
      console.log(name + ': attached picker and image decoder fallback passed')
    } finally { await browser.close() }
  }
} finally { server.kill() }
