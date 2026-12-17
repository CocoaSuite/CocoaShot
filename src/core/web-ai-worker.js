import { env, AutoModel, AutoProcessor, RawImage, SamModel } from '@huggingface/transformers'
import * as ort from 'onnxruntime-web'

const MODELS = {
  modnet:{repo:'Xenova/modnet',name:'MODNet',use:'Fast background removal for portraits',size:25888640,license:'Apache-2.0'},
  sam:{repo:'Xenova/slimsam-77-uniform',name:'SlimSAM',use:'Click to select objects',size:39833906,license:'Apache-2.0'},
  yunet:{repo:'opencv/face_detection_yunet',name:'YuNet',use:'Finds faces to blur or hide',size:232589,license:'MIT'}
}
const cacheName = k => 'cocoashot-ai-v1-' + k
const marker = k => new URL('./ai-ready-' + k, self.location.href).href
const faceURL = 'https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx'
let loaded = new Map(), queue = Promise.resolve(), configured = false
function configure(wasm) {
  if (configured) return
  configured = true
  env.allowLocalModels = false
  env.allowRemoteModels = true
  env.useBrowserCache = false
  env.useCustomCache = true
  for (const w of [ort.env.wasm, env.backends.onnx.wasm]) {
    w.wasmPaths = wasm; w.numThreads = 1; w.proxy = false
  }
}
async function installed(k) { return !!(await (await caches.open(cacheName(k))).match(marker(k))) }
async function status() {
  return Object.fromEntries(await Promise.all(Object.entries(MODELS).map(async ([k,m]) => [k,{...m,installed:await installed(k)}])))
}
async function release(k) {
  const v=loaded.get(k); loaded.delete(k)
  if (k==='sam') samCache=null
  if(v?.model?.dispose) await v.model.dispose()
  else if(v?.release) await v.release()
}
async function get(k, downloading=false, progress=()=>{}) {
  if (!MODELS[k]) throw new Error('This AI model is not yet available in the browser.')
  if (loaded.has(k)) return loaded.get(k)
  if (!downloading && !await installed(k)) throw new Error('MODEL_MISSING:'+k)
  // Keep only one model resident; SAM needs its embedding until the next operation.
  for(const old of [...loaded.keys()]) await release(old)
  const cache=await caches.open(cacheName(k))
  env.customCache=cache
  const m=MODELS[k]
  const opts={dtype:'fp32',device:'wasm',local_files_only:!downloading,progress_callback:p=>{if(p.status==='progress'&&p.total) progress({loaded:p.loaded,total:p.total,file:p.file})}}
  let value
  try {
    if(k==='yunet'){
      let res=await cache.match(faceURL)
      if(!res){
        if(!downloading) throw Error('MODEL_MISSING:'+k)
        res=await fetch(faceURL,{credentials:'omit'})
        if(!res.ok) throw Error('Model download failed: '+res.status)
        await cache.put(faceURL,res.clone())
      }
      const bytes=await res.arrayBuffer()
      progress({loaded:bytes.byteLength,total:bytes.byteLength,file:'YuNet'})
      value=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'})
    }else{
      const proc=await AutoProcessor.from_pretrained(m.repo,opts)
      const model=await (k==='sam'?SamModel:AutoModel).from_pretrained(m.repo,opts)
      value={proc,model}
    }
    await cache.put(marker(k),new Response('ready'))
    loaded.set(k,value)
    return value
  }catch(e){
    if(value?.model?.dispose) await value.model.dispose()
    if(value?.release) await value.release()
    // A browser can evict part of a cached model; allow the user to download it again.
    if(!downloading) { await cache.delete(marker(k)); throw new Error('MODEL_MISSING:'+k) }
    await caches.delete(cacheName(k))
    throw e
  }
}
const img=a=>new RawImage(new Uint8ClampedArray(a.data.buffer||a.data,a.data.byteOffset||0,a.w*a.h*4),a.w,a.h,4).rgb()
async function removeBg(a) {
  const {model,proc}=await get('modnet')
  const {pixel_values}=await proc(img(a))
  const t=(await model({input:pixel_values})).output[0]
  const mask=await RawImage.fromTensor(t.mul(255).to('uint8')).resize(a.w,a.h)
  return {w:a.w,h:a.h,mask:new Uint8Array(mask.data.buffer,mask.data.byteOffset,a.w*a.h)}
}
let samCache = null
async function samEmbed(a) {
  const { model, proc } = await get('sam')
  const image = img(a)
  const inputs = await proc(image)
  const emb = await model.get_image_embeddings(inputs)
  samCache = { image, inputs, emb, w: a.w, h: a.h }
  return true
}

async function samMask(a) {
  if (!samCache) throw new Error('No image')
  const { model, proc } = await get('sam')
  const { image, emb, w, h } = samCache
  const opts = {}
  let pts = a.points || [], labels = a.labels || []
  if (a.box) { pts = [[a.box[0], a.box[1]], [a.box[2], a.box[3]], ...pts]; labels = [2, 3, ...labels] }
  opts.input_points = [[pts]]; opts.input_labels = [[labels]]
  const inputs = await proc(image, opts)
  const out = await model({ ...emb, input_points: inputs.input_points, input_labels: inputs.input_labels })
  const masks = await proc.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes)
  const scores = out.iou_scores.data
  let best = 0
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i
  const m = masks[0]
  const n = w * h
  const res = new Uint8Array(n)
  const d = m.data
  for (let i = 0; i < n; i++) res[i] = d[best * n + i] ? 255 : 0
  return { w, h, mask: res, score: scores[best] }
}


async function faces(a) {
  const s = await get('yunet')
  a = { ...a, threshold: a.threshold ?? 0.5 }
  const S = 640
  const run = async (rx, ry, rw, rh) => {
    // Letterbox the region into 640 x 640, keeping its proportions.
    const k = Math.min(S / rw, S / rh)
    const n = S * S, f = new Float32Array(3 * n)
    const tw = Math.round(rw * k), th = Math.round(rh * k)
    for (let y = 0; y < th; y++) {
      const sy = Math.min(a.h - 1, Math.floor(ry + (y + 0.5) / k))
      for (let x = 0; x < tw; x++) {
        const sx = Math.min(a.w - 1, Math.floor(rx + (x + 0.5) / k))
        const i = (sy * a.w + sx) * 4, o = y * S + x
        f[o] = a.data[i + 2]; f[n + o] = a.data[i + 1]; f[2 * n + o] = a.data[i]
      }
    }
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S]) })
    const out = []
    for (const st of [8, 16, 32]) {
      const cls = r['cls_' + st].data, obj = r['obj_' + st].data, bb = r['bbox_' + st].data, cols = S / st
      for (let i = 0; i < cls.length; i++) {
        const sc = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])))
        if (sc < a.threshold) continue
        const c = i % cols, rr = Math.floor(i / cols)
        const cx = (c + bb[i * 4]) * st, cy = (rr + bb[i * 4 + 1]) * st, w = Math.exp(bb[i * 4 + 2]) * st, h = Math.exp(bb[i * 4 + 3]) * st
        out.push({ score: sc, box: [rx + (cx - w / 2) / k, ry + (cy - h / 2) / k, rx + (cx + w / 2) / k, ry + (cy + h / 2) / k] })
      }
    }
    return out
  }
  let all = await run(0, 0, a.w, a.h)
  // Small faces in a large photo are found in overlapping tiles as well.
  const big = Math.max(a.w, a.h)
  if (big > 800) {
    const n = Math.min(6, Math.ceil(big / 560)), tw = a.w / n, th = a.h / n, ov = 0.25
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x0 = Math.max(0, (i - ov) * tw), y0 = Math.max(0, (j - ov) * th)
      const x1 = Math.min(a.w, (i + 1 + ov) * tw), y1 = Math.min(a.h, (j + 1 + ov) * th)
      all = all.concat(await run(x0, y0, x1 - x0, y1 - y0))
    }
  }
  all.sort((p, q) => q.score - p.score)
  const iou = (p, q) => {
    const ix = Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])), iy = Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1]))
    const i = ix * iy, u = (p[2] - p[0]) * (p[3] - p[1]) + (q[2] - q[0]) * (q[3] - q[1]) - i
    // Also drop a box mostly inside a stronger one (the same face seen whole and in a tile).
    return Math.max(i / (u || 1), i / Math.max(1, Math.min((p[2] - p[0]) * (p[3] - p[1]), (q[2] - q[0]) * (q[3] - q[1]))) * 0.7)
  }
  const keep = []
  for (const d of all) if (!keep.some(k => iou(k.box, d.box) > 0.3)) keep.push(d)
  return keep.map(d => ({ label: 'face', score: d.score, box: d.box.map((v, i) => Math.max(0, Math.min(i % 2 ? a.h : a.w, v))) }))
}


const OPS={status,removeBg,samEmbed,samMask,faces,
  download:async(a,p)=>{await get(a.key,true,p);return true},
  remove:async a=>{await release(a.key);await caches.delete(cacheName(a.key));return true},
  setGpu:()=>false
}
self.onmessage=e=>{
  const {id,op,args,wasm}=e.data
  queue=queue.then(async()=>{
    try{
      configure(wasm)
      if(!OPS[op])throw Error('This AI tool is not yet available in the browser. Use CocoaShot desktop for this operation.')
      const result=await OPS[op](args,p=>self.postMessage({id,progress:p}))
      self.postMessage({id,ok:true,result})
    }catch(error){self.postMessage({id,ok:false,error:String(error?.message||error)})}
  })
}
