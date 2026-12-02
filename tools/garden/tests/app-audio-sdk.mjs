// Exercise the pinned App SDK's actual audio implementation. Only the native
// endpoint is substituted; property descriptors/setters and Uni calls are real.
import fs from 'node:fs'
import vm from 'node:vm'

export function appAudioSdk() {
 const runtime=fs.readFileSync(new URL('../../../mobile/tools/app-compiler/node_modules/@dcloudio/uni-app-plus/dist/uni.runtime.esm.js',import.meta.url),'utf8')
 const start=runtime.indexOf('const audios = {};'),end=runtime.indexOf('const eventNames = [',start)
 if(start<0||end<0)throw Error('Pinned App SDK audio implementation not found')
 const native=[]
 const plus={audio:{createPlayer(){
  const events={},player={styles:{},plays:0,stops:0,closed:false,
   setSessionCategory(value){this.category=value},setStyles(style){Object.assign(this.styles,style)},
   addEventListener(name,fn){(events[name]||=[]).push(fn)},
   play(){this.plays++;for(const fn of events.play||[])fn()},stop(){this.stops++;for(const fn of events.stop||[])fn()},
   pause(){for(const fn of events.pause||[])fn()},isPaused:()=>false,
   getDuration:()=>.62,getPosition:()=>0,getBuffered:()=>.62,close(){this.closed=true},
   emit(name,value){for(const fn of events[name]||[])fn(value)}}
  native.push(player);return player
 }}}
 const eventNames=['Canplay','Play','Pause','Stop','Ended','TimeUpdate','Error','Waiting','Seeking','Seeked']
 const globals={plus,setInterval,clearInterval,Date,Math,
  API_CREATE_INNER_AUDIO_CONTEXT:'createInnerAudioContext',defineSyncApi:(name,fn)=>fn,
  innerAudioContextEventNames:eventNames.map(n=>'on'+n),innerAudioContextOffEventNames:eventNames.map(n=>'off'+n),
  extend:Object.assign,isFunction:v=>typeof v==='function',capitalize:s=>s[0].toUpperCase()+s.slice(1),
  once:fn=>{let called=false;return()=>{if(!called){called=true;return fn()}}},
  getRealPath:src=>'file:///android_asset/apps/__UNI__E79D76D/www'+src}
 const createInnerAudioContext=vm.runInNewContext(runtime.slice(start,end)+';createInnerAudioContext',globals)
 return {api:{createInnerAudioContext},native}
}
