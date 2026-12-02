// Observe only connection state. No account, save, permission or network writes.
export function observeGardenNetwork(api,onStatus) {
 let active=true,revision=0,finished=false,timer,resolveReady,registered=false
 const ready=new Promise(resolve=>{resolveReady=resolve})
 const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);resolveReady()}
 const state=value=>typeof value?.isConnected==='boolean'?value.isConnected:value?.networkType==='none'?false:value?.networkType && value.networkType!=='unknown'?true:null
 const listener=value=>{if(!active)return;revision++;const connected=state(value);if(connected!==null)onStatus(connected)}
 try{if(typeof api.onNetworkStatusChange==='function'){api.onNetworkStatusChange(listener);registered=true}}catch{}
 const snapshotRevision=revision
 if(typeof api.getNetworkType==='function') {
  timer=setTimeout(finish,1500)
  try{api.getNetworkType({success:value=>{if(active && snapshotRevision===revision){const connected=state(value);if(connected!==null)onStatus(connected)}finish()},fail:finish})}catch{finish()}
 }else finish()
 return {ready,dispose(){active=false;finish();if(registered){try{api.offNetworkStatusChange?.(listener)}catch{}}}}
}
