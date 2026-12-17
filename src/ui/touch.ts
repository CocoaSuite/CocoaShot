import { h, icon } from './dom'
import { tr } from '../i18n'
import { isDesktop } from '../native'
export const touchQuery = matchMedia('(max-width: 720px), (pointer: coarse)')
export const touchWorkspace = () => !isDesktop && (touchQuery.matches || (navigator.maxTouchPoints > 1 && /iPad|Macintosh/.test(navigator.userAgent)))

/** Horizontal swipes anywhere on the panel; vertical scrolling and editing controls keep their own gestures. */
export function floatingPanel(id:string,label:string,glyph:string,direction:-1|1,collapsed=false) {
  const panel=h('aside',{class:'touch-panel '+id,id:'touch-'+id})
  const grip=h('button',{class:'touch-grab',type:'button','aria-label':tr('Hide')+' '+label},h('span'))
  const content=h('div',{class:'touch-panel-content'})
  const tab=h('button',{class:'touch-tab '+id,type:'button','aria-label':label,'aria-controls':panel.id},icon(glyph),h('span',label))
  const edge=h('div',{class:'touch-edge '+id,'aria-hidden':'true'})
  panel.append(grip,content)
  let suppress=0
  const set=(hide:boolean)=>{
    collapsed=hide;panel.classList.toggle('collapsed',hide);panel.inert=hide;panel.setAttribute('aria-hidden',String(hide))
    tab.hidden=!hide;edge.hidden=!hide;tab.setAttribute('aria-expanded',String(!hide))
    panel.dispatchEvent(new CustomEvent('panelvisibility',{detail:{collapsed:hide}}))
  }
  set(collapsed)
  let d:{id:number;x:number;y:number;width:number;offset:number;lastX:number;lastT:number;velocity:number;moved:boolean;opening:boolean;source:HTMLElement}|null=null
  const excluded=(target:EventTarget|null)=>target instanceof Element && !!target.closest('input,select,textarea,label,.sl,.cw,canvas,[contenteditable],[role=slider],.curve,.wheel,.ofld,.srow,.szc')
  function start(e:PointerEvent,opening:boolean,source:HTMLElement){
    if(e.button!==0||!e.isPrimary||d||(!opening&&excluded(e.target)))return
    const width=panel.offsetWidth+24
    d={id:e.pointerId,x:e.clientX,y:e.clientY,width,offset:opening?width:0,lastX:e.clientX,lastT:e.timeStamp,velocity:0,moved:false,opening,source}
    if(opening)source.setPointerCapture(e.pointerId)
  }
  panel.addEventListener('pointerdown',e=>start(e,false,panel),true)
  tab.addEventListener('pointerdown',e=>start(e,true,tab))
  edge.addEventListener('pointerdown',e=>start(e,true,edge))
  addEventListener('pointermove',e=>{
    if(!d||d.id!==e.pointerId)return
    const dx=(e.clientX-d.x)*direction,dy=e.clientY-d.y
    if(!d.moved){
      if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){d=null;return}
      if(Math.abs(dx)<10||Math.abs(dx)<Math.abs(dy)*1.5)return
      if((d.opening&&dx>0)||(!d.opening&&dx<0)){d=null;return}
      d.moved=true
      d.source.setPointerCapture(e.pointerId)
      panel.classList.add('dragging')
    }
    e.stopPropagation()
    d.offset=Math.max(0,Math.min(d.width,(d.opening?d.width:0)+dx))
    const dt=e.timeStamp-d.lastT
    if(dt>0)d.velocity=(e.clientX-d.lastX)*direction/dt
    d.lastX=e.clientX;d.lastT=e.timeStamp
    panel.style.setProperty('--swipe-x',d.offset*direction+'px')
  },true)
  function finish(e:PointerEvent,cancel:boolean){
    if(!d||d.id!==e.pointerId)return
    const s=d;d=null
    if(s.source.hasPointerCapture(e.pointerId))s.source.releasePointerCapture(e.pointerId)
    if(!s.moved)return
    suppress=performance.now()+350
    const v=e.timeStamp-s.lastT<100?s.velocity:0
    set(cancel?collapsed:v>.35?true:v<-.35?false:s.offset>s.width*.4)
    panel.getBoundingClientRect();panel.classList.remove('dragging');panel.style.removeProperty('--swipe-x')
  }
  addEventListener('pointerup',e=>finish(e,false),true)
  addEventListener('pointercancel',e=>finish(e,true),true)
  for(const el of [panel,tab,edge])el.addEventListener('click',e=>{
    if(performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation()}
  },true)
  grip.addEventListener('click',()=>set(true))
  tab.addEventListener('click',()=>set(false))
  return {panel,content,tab,edge,set}
}
