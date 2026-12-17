/** Local, explicitly saved project copies. No upload or background recovery is implied. */
export interface RecentProject {
  id:string; name:string; at:number; layers:number; w:number; h:number; thumb?:string
}
const DB='cocoashot-recent-projects', STORE='projects', META='metadata'
let db:Promise<IDBDatabase>|null=null
function database(){
  if(!db) db=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(DB,1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore(STORE)
      req.result.createObjectStore(META,{keyPath:'id'})
    }
    req.onsuccess=()=>{const value=req.result;value.onversionchange=()=>{value.close();db=null};resolve(value)}
    req.onerror=()=>reject(req.error||Error('Project storage unavailable'))
    req.onblocked=()=>reject(Error('Project storage is busy'))
  }).catch(e=>{db=null;throw e})
  return db
}
function done(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('Storage failed'));tx.onabort=()=>reject(tx.error||Error('Storage cancelled'))})}
function read<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
export async function listRecent():Promise<RecentProject[]>{
  const d=await database();return (await read(d.transaction(META).objectStore(META).getAll()) as RecentProject[]).sort((a,b)=>b.at-a.at)
}
export async function storeRecent(meta:RecentProject,data:Uint8Array|ArrayBuffer){
  const d=await database();const tx=d.transaction([STORE,META],'readwrite'), finished=done(tx)
  // Store plain binary data, not a Blob reference (WebKit can lose Blob backing files).
  const bytes = data instanceof Uint8Array ? new Uint8Array(data).buffer : data.slice(0)
  tx.objectStore(STORE).put(bytes,meta.id)
  tx.objectStore(META).put(meta)
  await finished
}
export async function readRecent(id:string):Promise<ArrayBuffer|null>{
  const d=await database();const value=await read(d.transaction(STORE).objectStore(STORE).get(id)) as Blob|ArrayBuffer|undefined
  // Old versions used Blob records; keep them readable.
  return value instanceof ArrayBuffer ? value : value ? value.arrayBuffer() : null
}
export async function deleteRecent(id:string){
  const d=await database();const tx=d.transaction([STORE,META],'readwrite'), finished=done(tx)
  tx.objectStore(STORE).delete(id);tx.objectStore(META).delete(id);await finished
}
