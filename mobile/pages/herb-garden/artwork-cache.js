// Public, account-independent art only. Never mix these files with game saves.
export function createArtworkRequest() {
 const listeners=new Set()
 return {cancelled:false,cancel(){if(this.cancelled)return;this.cancelled=true;for(const fn of listeners){try{fn()}catch{}}listeners.clear()},onCancel(fn){if(this.cancelled){fn();return ()=>{}}listeners.add(fn);return ()=>listeners.delete(fn)}}
}
function cancelledError(){const error=Error('Artwork request cancelled');error.code='GARDEN_ARTWORK_CANCELLED';error.retryable=false;return error}
function assertActive(request){if(request?.cancelled)throw cancelledError()}
function retryPause(attempt,request,custom){
 assertActive(request)
 return new Promise((resolve,reject)=>{
  let settled=false,timer,stop=()=>{}
  const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);stop();fn(value)}
  stop=request?.onCancel(()=>finish(reject,cancelledError())) || stop
  if(custom)Promise.resolve().then(()=>custom(attempt)).then(()=>finish(resolve),e=>finish(reject,e))
  else timer=setTimeout(()=>finish(resolve),attempt*500)
 })
}

export function createArtworkCache({ api, filesystem, directory, manifest, origin, downloadTimeout=60000, retryDelay }) {
 const pending = new Map(), session = new Map()
 const fileFor = key => directory + '/' + manifest[key].filename
 const imageInfo = (file,request) => new Promise((resolve,reject)=>{
  let settled=false,stop=()=>{}
  const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);stop();fn(value)}
  const timer=setTimeout(()=>finish(reject,Error('Artwork decode timed out')),12000)
  stop=request?.onCancel(()=>finish(reject,cancelledError())) || stop
  if(settled)return
  try{api.getImageInfo({src:file,success:v=>finish(resolve,v),fail:e=>finish(reject,e)})}catch(error){finish(reject,error)}
 })
 async function valid(key, file, request) {
  assertActive(request)
  const spec = manifest[key]
  if (filesystem.statSync(file).size !== spec.bytes) throw Error('Artwork size mismatch')
  const info = await imageInfo(file,request)
  assertActive(request)
  if (info.width !== spec.width || info.height !== spec.height || (info.type === 'jpg' ? 'jpeg' : info.type) !== spec.type) throw Error('Artwork format mismatch')
 }
 async function read(key, progress, request) {
  assertActive(request)
  const cache = fileFor(key)
  for (const file of [...new Set([session.get(key), cache].filter(Boolean))]) {
   try { await valid(key, file,request); session.set(key,file); return file } catch(error) { assertActive(request); /* Missing/corrupt public art: fetch the same immutable image. */ }
  }
  session.delete(key)
  let response
  for(let attempt=1;attempt<=3;attempt++) {
   try {
    assertActive(request)
    progress(0,{attempt,retrying:attempt>1})
    response=await new Promise((resolve,reject)=>{
     let settled=false,task,stop=()=>{}
     const finish=(callback,value)=>{if(settled)return;settled=true;clearTimeout(timer);stop();callback(value)}
     const timer=setTimeout(()=>{finish(reject,Error('Artwork download timed out'));try{task?.abort?.()}catch{}},downloadTimeout)
     stop=request?.onCancel(()=>{finish(reject,cancelledError());try{task?.abort?.()}catch{}}) || stop
     if(settled)return
     try {
      task=api.downloadFile({url:manifest[key].url || origin+'/'+manifest[key].filename,timeout:downloadTimeout,success:value=>finish(resolve,value),fail:error=>finish(reject,error)})
      task?.onProgressUpdate?.(event=>{
       if(settled)return
       const ratio=event.totalBytesExpectedToWrite>0?event.totalBytesWritten/event.totalBytesExpectedToWrite:event.progress/100
       if(Number.isFinite(ratio))progress(Math.max(0,Math.min(.95,ratio)),{attempt,retrying:attempt>1})
      })
     }catch(error){finish(reject,error)}
    })
    if(response.statusCode!==200 || !response.tempFilePath) {
     const error=Error('Artwork download unavailable');error.retryable=[408,429].includes(response.statusCode)||response.statusCode>=500;throw error
    }
    break
   }catch(error){
    assertActive(request)
    const message=String(error?.errMsg || error?.message || '')
    if(attempt===3 || error?.retryable===false || /domain list|not in.*domain|invalid url|certificate/i.test(message))throw error
    await retryPause(attempt,request,retryDelay)
   }
  }
  await valid(key, response.tempFilePath,request)
  assertActive(request)
  let file=response.tempFilePath
  try { filesystem.copyFileSync(file, cache); file=cache } catch { /* Valid temporary HD art is still reusable when persistent storage is full. */ }
  session.set(key,file); return file
 }
 return {
  load(key,onProgress,request) {
   if(!manifest[key])return Promise.reject(Error('Unknown artwork'))
   if(request?.cancelled)return Promise.reject(cancelledError())
   let job=pending.get(key)
   if(!job){
    job={progress:0,listeners:new Set(),subscribers:0,request:createArtworkRequest(),finished:false};pending.set(key,job)
    const report=(value,detail)=>{job.progress=Math.max(job.progress,value);job.detail=detail;for(const callback of job.listeners){try{callback(job.progress,detail)}catch{}}}
    job.promise=Promise.resolve().then(()=>read(key,report,job.request)).then(file=>{report(1);return file}).finally(()=>{job.finished=true;if(pending.get(key)===job)pending.delete(key);job.listeners.clear()})
   }
   job.subscribers++
   return new Promise((resolve,reject)=>{
    let settled=false,stop=()=>{}
    const finish=(fn,value)=>{if(settled)return;settled=true;stop();job.listeners.delete(onProgress);job.subscribers--;if(!job.finished && job.subscribers===0){if(pending.get(key)===job)pending.delete(key);job.request.cancel()}fn(value)}
    stop=request?.onCancel(()=>finish(reject,cancelledError())) || stop
    if(!settled && typeof onProgress==='function'){job.listeners.add(onProgress);try{onProgress(job.progress,job.detail)}catch{}}
    job.promise.then(value=>finish(resolve,value),error=>finish(reject,error))
   })
  },
  invalidate(key) {
   if (manifest[key]) { session.delete(key); try { filesystem.unlinkSync(fileFor(key)) } catch { /* Only this public artwork file is replaceable. */ } }
  }
 }
}

export async function collectArtwork(manifest,load,onProgress=()=>{},request) {
 const images={},failed=[]
 const emit=event=>{if(request?.cancelled)return;try{onProgress(event)}catch{/* Readiness is still checked by the caller. */}}
 const keys=Object.keys(manifest);let index=0
 const worker=async()=>{while(index<keys.length && !request?.cancelled){const key=keys[index++]
  try{
   images[key]=await load(key,(progress,detail)=>emit({key,bytes:manifest[key].bytes,progress:Math.min(.95,progress),status:detail?.retrying?'retrying':'loading',attempt:detail?.attempt || 1}),request)
   if(request?.cancelled){delete images[key];break}
   emit({key,bytes:manifest[key].bytes,progress:1,status:'ready',src:images[key]})
  }catch{if(request?.cancelled)break;failed.push(key);emit({key,bytes:manifest[key].bytes,progress:0,status:'failed'})}
 }}
 await Promise.all(Array.from({length:Math.min(3,keys.length)},worker))
 return request?.cancelled?{images,failed,cancelled:true}:{images,failed}
}
