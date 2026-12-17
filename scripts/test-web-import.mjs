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
      await page.locator('.welcome-card').waitFor()
      assert.equal(await page.locator('.welcome-brand strong').evaluate(e=>getComputedStyle(e).color),'rgb(138, 167, 217)')
      await page.waitForFunction(()=>{const img=document.querySelector('.welcome-photo');return img?.complete&&img.naturalWidth===340&&img.naturalHeight===510})
      assert.match(await page.locator('.welcome-photo').getAttribute('src'),/welcome-cacao-green\.avif/)
      assert.match(await page.locator('.welcome-left').evaluate(e=>getComputedStyle(e,'::after').backgroundImage),/0\.98/)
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
      console.log(name + ': welcome screen, attached picker and decoder fallback passed')
      // Import can publish the document before its asynchronous job finishes.
      await page.waitForFunction(()=>!window.cocoashot.job)
      const saved=await page.evaluate(()=>window.cocoashot.saveProject())
      assert.equal(saved,true,'Save project failed: '+await page.locator('#toasts').innerText().catch(()=>'')) 
      await page.waitForFunction(()=>!window.cocoashot.job)
      const records=await page.evaluate(()=>new Promise((resolve,reject)=>{
        const r=indexedDB.open('cocoashot-recent-projects',1)
        r.onerror=()=>reject(r.error)
        r.onsuccess=()=>{
          const db=r.result
          const q=db.transaction('metadata').objectStore('metadata').getAll()
          q.onsuccess=()=>{db.close();resolve(q.result.map(x=>({name:x.name,id:x.id})))}
          q.onerror=()=>{db.close();reject(q.error)}
        }
      }))
      assert.ok(records.some(r=>r.name==='photo'),'No saved photo in local metadata: '+JSON.stringify(records)+'; '+await page.locator('#toasts').innerText().catch(()=>''))
      assert.equal(await page.evaluate(()=>window.cocoashot.closeDoc()),true,'Close project failed')
      await page.waitForFunction(()=>window.cocoashot.doc===null)
      await page.locator('.welcome-card').waitFor()
      try { await page.locator('.welcome-row').filter({hasText:'photo'}).waitFor({timeout:10000}) }
      catch(e){throw new Error('Recent project row missing: '+await page.locator('.welcome-list').innerText()+'; '+e.message)}
      await page.locator('.welcome-row').filter({hasText:'photo'}).click()
      await page.waitForFunction(()=>window.cocoashot.doc?.name==='photo')
      // Use the existing editor rather than a mock. Simulate touch with a real touch-capable context.
      await page.evaluate(()=>{const app=window.cocoashot;window.gestureCounts={undo:0,redo:0};app.undo=()=>window.gestureCounts.undo++;app.redo=()=>window.gestureCounts.redo++})
      const vp=await page.locator('#desk canvas.view').boundingBox()
      const cx=vp.x+vp.width/2, cy=vp.y+vp.height/2
      await page.touchscreen.tap(cx,cy);await page.touchscreen.tap(cx,cy)
      await page.waitForFunction(()=>window.gestureCounts.undo===1)
      await page.touchscreen.tap(cx,cy);await page.touchscreen.tap(cx,cy);await page.touchscreen.tap(cx,cy)
      await page.waitForFunction(()=>window.gestureCounts.redo===1)
      assert.deepEqual(await page.evaluate(()=>window.gestureCounts),{undo:1,redo:1})
      const tools=page.locator('#touch-tool-panel')
      if(await tools.count()){
        const rect=await tools.boundingBox()
        // Start on the body (not the grip) and drag horizontally toward the edge.
        await page.mouse.move(rect.x+rect.width*.65,rect.y+rect.height*.60)
        await page.mouse.down();await page.mouse.move(rect.x-5,rect.y+rect.height*.60,{steps:10});await page.mouse.up()
        await page.waitForFunction(()=>document.querySelector('#touch-tool-panel').classList.contains('collapsed'))
        const edge=page.locator('.touch-edge.tool-panel')
        const er=await edge.boundingBox()
        await page.mouse.move(er.x+5,er.y+er.height*.5);await page.mouse.down();await page.mouse.move(er.x+rect.width+50,er.y+er.height*.5,{steps:10});await page.mouse.up()
        await page.waitForFunction(()=>!document.querySelector('#touch-tool-panel').classList.contains('collapsed'))
        const slider=page.locator('#touch-layer-panel input[type=range]').first()
        if(await slider.isVisible()){
          const sr=await slider.boundingBox()
          await page.mouse.move(sr.x+sr.width*.8,sr.y+sr.height/2);await page.mouse.down();await page.mouse.move(sr.x+sr.width*.2,sr.y+sr.height/2,{steps:8});await page.mouse.up()
          assert.equal(await page.locator('#touch-layer-panel').evaluate(e=>e.classList.contains('collapsed')),false)
        }
      }
      // Each style must use the real corresponding UI and keep tabs out of all panel bounds.
      const overlap=()=>page.evaluate(()=>{
        const tab=document.querySelector('#doctabs').getBoundingClientRect()
        return Array.from(document.querySelectorAll('.touch-panel:not(.collapsed),.touch-tab:not([hidden]),.touch-edge:not([hidden])')).filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&tab.left<r.right&&tab.right>r.left&&tab.top<r.bottom&&tab.bottom>r.top}).map(e=>e.className)
      })
      // Reproduce iPad landscape, including wrapped header and multiple tabs.
      await page.setViewportSize({width:1024,height:768})
      await page.evaluate(async png=>{
        const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0))
        await window.cocoashot.openFile({name:'second.png',type:'image/png',data:bytes.buffer})
      },png)
      await page.waitForFunction(()=>window.cocoashot.docs.length===2&&!window.cocoashot.job)
      for(const style of ['ps','sai','classic']){
        await page.evaluate(style=>{const app=window.cocoashot;app.settings.uiStyle=style;app.emit('style')},style)
        await page.waitForFunction(style=>document.documentElement.classList.contains('ui-'+style),style)
        assert.equal(await page.locator('#app > #doctabs').count(),1)
        assert.deepEqual(await overlap(),[])
        const layout=await page.evaluate(()=>{const tabs=document.querySelector('#doctabs').getBoundingClientRect(),mid=document.querySelector('#mid').getBoundingClientRect(),top=document.querySelector('#top').getBoundingClientRect();return {gap:mid.top-tabs.bottom,headerGap:tabs.top-top.bottom,display:getComputedStyle(document.querySelector('#app')).display}})
        assert.ok(layout.gap>=-0.5&&layout.headerGap>=-0.5,JSON.stringify(layout))
        assert.equal(layout.display,'grid')
        if(style==='ps'){assert.equal(await page.locator('#touch-tool-panel #strip').count(),1);assert.equal(await page.locator('#app > #opts').count(),1)}
        if(style==='sai'){assert.equal(await page.locator('#touch-tool-panel .tiles').count(),1);assert.equal(await page.locator('#touch-layer-panel .navbox').count(),1);assert.equal(await page.locator('#app > #saibar').count(),1)}
        if(style==='classic')assert.equal(await page.locator('#touch-tool-panel #tools').count(),1)
      }
      await page.setViewportSize({width:390,height:844})
      await page.waitForTimeout(350)
      assert.deepEqual(await overlap(),[])
      await page.setViewportSize({width:1180,height:820})
      await page.locator('#top button[aria-label="Settings"]').click()
      await page.locator('.set nav button').filter({hasText:'AI models'}).click()
      await page.locator('.set section .mrow').filter({hasText:'MODNet'}).waitFor()
      assert.equal(await page.locator('.set section .mrow').count(),3)
      console.log(name + ': undo/redo taps, floating panels and local AI model manager passed')
    } finally { await browser.close() }
  }
} finally { server.kill() }
