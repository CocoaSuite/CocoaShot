import type { App } from '../app'
import { h, icon, logo, toast, confirmBox } from './dom'
import { native } from '../native'
import { listRecent, deleteRecent } from '../core/recent-projects'
import { loadProject } from '../core/io'
import { tr, tn } from '../i18n'
import '../styles/welcome.css'

const KEY='cocoashot.welcome.skip'
const HIDDEN='cocoashot.welcome.hidden-native'
function skipped(){try{return localStorage.getItem(KEY)==='1'}catch{return false}}
function hiddenPaths():string[]{try{return JSON.parse(localStorage.getItem(HIDDEN)||'[]')}catch{return []}}
const stamp=(at:number)=>new Date(at).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})
interface Row { id:string;name:string;meta:string;thumb?:string;open?:boolean;activate:()=>void|Promise<void>;remove?:()=>void|Promise<void> }

export function welcomeScreen(app:App, desk:HTMLElement, run:Record<string,()=>void>) {
  const quick=h('div',{class:'welcome-quick',hidden:true},h('button',{class:'pri big',onclick:()=>run.newImage()},tr('New image')),h('button',{class:'big',onclick:()=>run.open()},tr('Open image')),h('button',{class:'big',onclick:()=>run.openProject()},tr('Open project')),h('button',{onclick:()=>show()},'Welcome'))
  desk.append(quick)
  const overlay=h('div',{class:'start welcome-overlay',hidden:true})
  const list=h('div',{class:'welcome-list'})
  const recovery=h('div',{class:'welcome-recovery'})
  let managing=false,version=0
  const checkbox=h('input',{type:'checkbox',checked:skipped()})
  checkbox.addEventListener('change',()=>{try{localStorage.setItem(KEY,checkbox.checked?'1':'0')}catch{}})
  const manage=h('button',{class:'welcome-link',onclick:()=>{managing=!managing;manage.textContent=managing?'Done':'Manage...';void refresh()}},'Manage...')
  const close=()=>{overlay.hidden=true;quick.hidden=!!app.doc;version++;managing=false;manage.textContent='Manage...'}
  const picture=h('picture',{class:'welcome-art'},h('source',{type:'image/avif',srcset:import.meta.env.BASE_URL+'welcome-cacao.avif'}),h('img',{class:'welcome-photo',src:import.meta.env.BASE_URL+'welcome-cacao.webp',alt:''}))
  const wordmark=h('h1',{class:'welcome-brand'},logo(),h('span','Cocoa',h('strong','Shot')))
  const left=h('div',{class:'welcome-left'},picture,wordmark,h('div',{class:'welcome-actions'},
    h('button',{class:'pri welcome-main',onclick:()=>run.newImage()},'+ New project'),
    h('button',{onclick:()=>run.open()},tr('Open image')),
    h('button',{onclick:()=>run.openProject()},'Open project...'),
    h('button',{class:'welcome-paste',onclick:()=>run.newPaste()},tr('Paste from clipboard')),
    h('p','Tip: remove backgrounds, select objects and edit images locally.')))
  const right=h('div',{class:'welcome-right'},h('h2','Recent projects'),recovery,list,
    h('div',{class:'welcome-footer'},h('label',checkbox,"Don't show on start"),manage,h('button',{class:'welcome-link',onclick:close},tr('Close'))))
  const card=h('div',{class:'welcome-card',role:'dialog','aria-modal':'true','aria-label':'CocoaShot welcome'},left,right)
  overlay.append(card)
  document.body.append(overlay)
  function show(){
    if(!overlay.hidden)return
    quick.hidden=true;overlay.hidden=false;checkbox.checked=skipped();void refresh();requestAnimationFrame(()=>{if(!overlay.hidden)(card.querySelector('.welcome-main') as HTMLElement)?.focus()})
  }
  function sync(){
    if(app.doc){if(!overlay.hidden)close();quick.hidden=true}
    else if(!skipped()){if(overlay.hidden)show();else void refresh()}
    else {overlay.hidden=true;quick.hidden=false}
  }
  async function refresh(){
    if(overlay.hidden)return
    const generation=++version
    const rows:Row[]=app.docs.map(d=>({id:d.rid,name:d.name,meta:tn(d.layers.length,'{0} layer','{0} layers')+' · '+d.w+' × '+d.h,thumb:app.thumb(d),open:true,activate:()=>{app.activate(d);close()}}))
    const ids=new Set(app.docs.map(d=>d.rid))
    const paths=new Set(app.docs.flatMap(d=>[d.path,d.projectPath]).filter(Boolean))
    recovery.replaceChildren()
    try {
      const desktop=native
      if(desktop){
        const got=await desktop.loadRecovery()
        const items=!got?[]:got instanceof ArrayBuffer?[{id:'legacy',data:got}]:got
        if(generation!==version)return
        if(items.length&&!app.doc)recovery.append(h('div',{class:'welcome-recover'},h('span','Unsaved work can be recovered.'),h('button',{onclick:async()=>{await desktop.clearRecovery();void refresh()}},tr('Discard')),h('button',{class:'pri',onclick:async()=>{
          for(const item of items)try{const d=await loadProject(item.data,'Recovered.cocoashot');d.modified=true;if(item.id!=='legacy')d.rid=item.id;app.setDoc(d);if(item.id==='legacy'){await desktop.saveRecovery(item.data as any,d.rid);await desktop.clearRecovery('legacy')}}catch{toast(tr('One recovered image could not be read'),{err:true})}
        }},tr('Recover'))))
        for(const r of await desktop.recent()){
          if(paths.has(r.path)||hiddenPaths().includes(r.path))continue
          rows.push({id:r.path,name:r.name,meta:stamp(r.at),thumb:r.thumb,activate:async()=>{const f=await desktop.readPath(r.path);if(f)await app.openFile(f);else toast(tr('That file has moved or been deleted'),{err:true})},remove:()=>{try{localStorage.setItem(HIDDEN,JSON.stringify([...hiddenPaths(),r.path]))}catch{} }})
        }
      }else{
        for(const r of await listRecent()){
          if(ids.has(r.id))continue
          rows.push({id:r.id,name:r.name,meta:tn(r.layers,'{0} layer','{0} layers')+' · '+stamp(r.at),thumb:r.thumb,activate:async()=>{await app.reopenRecent(r.id,r.name)},remove:async()=>{
            if(await confirmBox('Remove local copy?', 'This removes the copy stored in this browser, not your downloaded project file.', 'Remove')==='yes')await deleteRecent(r.id)
          }})
        }
      }
      if(generation!==version||overlay.hidden)return
      list.replaceChildren()
      if(!rows.length)list.append(h('p',{class:'welcome-empty'},'No recent projects yet. Open an image or create a project to get started.'))
      for(const row of rows){
        const text=h('span',{class:'welcome-row-text'},h('span',{class:'welcome-row-name'},row.name,row.open&&h('small','open now')),h('span',{class:'welcome-row-meta'},row.meta))
        const thumb=h('span',{class:'welcome-thumb'},row.thumb?h('img',{src:row.thumb,alt:''}):icon('image'))
        const button=h('button',{class:'welcome-row',onclick:()=>{void Promise.resolve(row.activate()).catch(e=>toast(e.message||String(e),{err:true}))}},thumb,text)
        const entry=h('div',{class:'welcome-entry'},button)
        if(managing&&row.remove)entry.append(h('button',{class:'welcome-remove','aria-label':'Remove '+row.name,onclick:async()=>{try{await row.remove!();await refresh()}catch(e:any){toast(e.message,{err:true})}}},icon('trash')))
        list.append(entry)
      }
    }catch(e:any){if(generation===version)list.replaceChildren(h('p',{class:'welcome-empty'},'Recent projects are unavailable: '+(e.message||String(e))))}
  }
  document.addEventListener('keydown',e=>{if(overlay.hidden||document.querySelector('.modal'))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close()}else if(e.key==='Tab'){const items=Array.from(card.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled])'));if(items.length){const i=items.indexOf(document.activeElement as HTMLElement);if(i<0||(!e.shiftKey&&i===items.length-1)||(e.shiftKey&&i===0)){e.preventDefault();items[e.shiftKey?items.length-1:0].focus()}}}else if(!(e.target instanceof Element&&card.contains(e.target))){e.stopImmediatePropagation()}},true)
  overlay.addEventListener('click',e=>{if(e.target===overlay)close()})
  overlay.addEventListener('dragover',e=>e.preventDefault())
  overlay.addEventListener('drop',async e=>{e.preventDefault();for(const f of Array.from(e.dataTransfer?.files||[]))await app.openFile({name:f.name,type:f.type,path:native?.pathForFile?.(f),data:await f.arrayBuffer()})})
  app.on('recent',()=>void refresh())
  return {show,sync}
}
