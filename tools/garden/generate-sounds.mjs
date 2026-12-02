import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {gardenSoundWav,SOUND_SECONDS,SOUND_RATE} from '../../mobile/pages/herb-garden/garden-sound-pcm.js'
const root=fileURLToPath(new URL('../../',import.meta.url)),folder=path.join(root,'mobile/pages/herb-garden/assets/sounds')
fs.mkdirSync(folder,{recursive:true})
const files=[]
for(const kind of ['harvest','reward']){
 const bytes=Buffer.from(gardenSoundWav(kind)),file='garden-'+kind+'-v1.wav'
 fs.writeFileSync(path.join(folder,file),bytes)
 files.push({kind,file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),seconds:SOUND_SECONDS[kind],sampleRate:SOUND_RATE})
}
console.log(JSON.stringify({originalProceduralAudio:true,files},null,2))
