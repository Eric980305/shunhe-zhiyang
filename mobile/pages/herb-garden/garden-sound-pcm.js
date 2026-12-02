// Original, deterministic short compositions; no recorded or remote media.
// All platforms hear the same samples. App WAVs are built from this module;
// WeChat writes those WAVs into its private sandbox, H5 uses an AudioBuffer.
export const SOUND_VERSION = 1
export const SOUND_RATE = 22050
export const SOUND_SECONDS = { harvest: .27, reward: .62 }

export function gardenSoundPcm(kind) {
 if (!Object.prototype.hasOwnProperty.call(SOUND_SECONDS,kind)) throw Error('Unknown garden cue')
 const duration=SOUND_SECONDS[kind],data=new Float32Array(Math.ceil(duration*SOUND_RATE))
 const notes=kind==='harvest'?[[0,784,.09,.38],[.075,1046.5,.07,.28]]:[[0,1046.5,.16,.28],[.095,1318.5,.17,.27],[.19,1568,.19,.29]]
 for(let i=0;i<data.length;i++){
  const t=i/SOUND_RATE;let sample=0
  for(const [offset,hz,decay,level] of notes){
   const x=t-offset;if(x<0)continue
   const attack=1-Math.exp(-x/.0025),envelope=attack*Math.exp(-x/decay)
   const fundamental=Math.sin(2*Math.PI*hz*x)
   const color=kind==='harvest'?.24*Math.sin(2*Math.PI*hz*2.01*x)+.09*Math.sin(2*Math.PI*hz*3.02*x):.19*Math.sin(2*Math.PI*hz*2.76*x)
   sample+=(fundamental+color)*envelope*level
  }
  // A short fade removes clicks at both boundaries without a long noisy tail.
  const fade=Math.min(1,t/.003,Math.max(0,(duration-t)/.028))
  data[i]=Math.max(-.85,Math.min(.85,sample*fade))
 }
 data[0]=0;data[data.length-1]=0
 return data
}

export function gardenSoundWav(kind) {
 const pcm=gardenSoundPcm(kind),buffer=new ArrayBuffer(44+pcm.length*2),view=new DataView(buffer)
 const ascii=(at,text)=>{for(let n=0;n<text.length;n++)view.setUint8(at+n,text.charCodeAt(n))}
 ascii(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);ascii(8,'WAVE');ascii(12,'fmt ')
 view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true)
 view.setUint32(24,SOUND_RATE,true);view.setUint32(28,SOUND_RATE*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true)
 ascii(36,'data');view.setUint32(40,pcm.length*2,true)
 for(let i=0;i<pcm.length;i++)view.setInt16(44+i*2,Math.round(pcm[i]*32767),true)
 return buffer
}
