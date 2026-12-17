import './styles/app.css'
import { App } from './app'
import { buildShell } from './ui/shell'
import { selectTools } from './tools/select'
import { cropTools } from './tools/crop'
import { bgTools } from './tools/background'
import { highlightTools } from './tools/highlight'
import { paintTools } from './tools/paint'
import { adjustTool, alphaTool, curvesTool, gradientMapTool, levelsTool } from './tools/adjust'
import { redactTools } from './tools/redact'
import { expandTools } from './tools/expand'
import { aiTools } from './tools/ai'
import { annotateTools } from './tools/annotate'
import { viewTools } from './tools/view'
import { filterTool } from './tools/filters'
import { effectsTool } from './tools/effects'
import { transformTool } from './tools/transform'
import { gradientTool } from './tools/gradient'
import { native } from './native'
import { checkForUpdates } from './ui/update'

const app = new App()
for (const t of [...selectTools(app), ...cropTools(app), ...expandTools(app), ...bgTools(app), ...highlightTools(app), ...paintTools(app), adjustTool(app), levelsTool(app), curvesTool(app), gradientMapTool(app), alphaTool(app), ...redactTools(app), ...aiTools(app), ...annotateTools(app), ...viewTools(app), filterTool(app), effectsTool(app), transformTool(app), gradientTool(app)]) app.tools.set(t.id, t)
buildShell(app, document.getElementById('app')!)
app.setTool('move')
// The new welcome screen is the default entry point. The Help menu still offers the existing tour.
if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker
  let previous = sw.controller
  let refreshing = false
  sw.addEventListener('controllerchange', () => {
    const updated = !!previous && previous !== sw.controller
    previous = sw.controller
    // Never reload with an open document or an operation in progress.
    if (updated && !app.docs.length && !app.job && !refreshing && !document.querySelector('.modal')) {
      refreshing = true
      location.reload()
    }
  })
  window.addEventListener('load', async () => {
    try {
      const reg = await sw.register('./sw.js', { updateViaCache: 'none' })
      const check = () => { if (document.visibilityState === 'visible') void reg.update().catch(console.warn) }
      check()
      document.addEventListener('visibilitychange', check)
    } catch(e) { console.warn(e) }
  }, { once: true })
}
if (native && !app.settings.gpu) native.ai('setGpu', { on: false })
// Tell the app the interface is up (this keeps a code-only update). Sent once the first frame is drawn,
// so closing CocoaShot right after starting it no longer rolls an update back.
requestAnimationFrame(() => setTimeout(() => native?.appStarted?.(), 300))
if (native && app.settings.checkUpdates) setTimeout(() => checkForUpdates(app, true), 5000)
;(window as any).cocoashot = app
