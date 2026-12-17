import { native } from '../native'
import { samCache } from './ai-cache'

export const WEB_MODELS = {
  modnet: { repo:'Xenova/modnet', name:'MODNet', use:'Fast background removal for portraits', size:25888640, license:'Apache-2.0' },
  sam: { repo:'Xenova/slimsam-77-uniform', name:'SlimSAM', use:'Click to select objects', size:39833906, license:'Apache-2.0' },
  yunet: { repo:'opencv/face_detection_yunet', name:'YuNet', use:'Finds faces to blur or hide', size:232589, license:'MIT' }
}
let worker: Worker | null = null
let id = 0
const pending = new Map<number, { resolve:(v:any)=>void; reject:(e:Error)=>void; progress?:(p:any)=>void }>()
function stop(error: Error) {
  worker?.terminate(); worker = null; samCache.key = ''
  for (const p of pending.values()) p.reject(error)
  pending.clear()
}
function getWorker() {
  if (worker) return worker
  const w = new Worker(new URL('./web-ai-worker.js', import.meta.url), { type:'module' })
  worker = w
  w.onmessage = e => {
    const p = pending.get(e.data.id)
    if (!p) return
    if (e.data.progress) { p.progress?.(e.data.progress); return }
    pending.delete(e.data.id)
    e.data.ok ? p.resolve(e.data.result) : p.reject(new Error(e.data.error))
  }
  w.onerror = e => stop(new Error('Browser AI engine: ' + (e.message || 'worker stopped')))
  w.onmessageerror = () => stop(new Error('Browser AI engine could not read the result'))
  return w
}
export function webAI(op:string, args:any = {}, progress?:(p:any)=>void):Promise<any> {
  if (op === 'removeBg' || op === 'faces' || ((op === 'download' || op === 'remove') && args.key !== 'sam') || (op === 'remove' && args.key === 'sam')) samCache.key = ''
  const request = ++id
  return new Promise((resolve,reject) => {
    pending.set(request,{resolve,reject,progress})
    try { getWorker().postMessage({id:request,op,args,wasm: new URL(import.meta.env.DEV ? '/node_modules/onnxruntime-web/dist/' : './ort/', document.baseURI).href}) }
    catch (e) { pending.delete(request); reject(e) }
  })
}
export function aiCall(op:string,args?:any,progress?:(p:any)=>void) {
  return native ? native.ai(op,args,progress) : webAI(op,args,progress)
}
export function cancelAI() { if (native) void native.aiCancel(); else stop(new Error('Cancelled')) }
