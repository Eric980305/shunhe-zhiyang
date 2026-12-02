// All stages are generated cutouts; crop frames preserve the atlas cell ratio.
import {HERB_FRAMES} from './art-frames.js'
import {HERB_CATALOG} from './herb-catalog.js'
const sources=["https://health.linkwise.site/api/v1/herb-garden/art/herbs-ba7ee32489f55f7b2eb14c0c35435b669f4d83eaff5248058fd87f10a922e018.png", "https://health.linkwise.site/api/v1/herb-garden/art/herbs-b512b5865121402ec0dfb56ead4315fd0f773e7f7ff7d1e9a3a968afd9e5d992.png", "https://health.linkwise.site/api/v1/herb-garden/art/herbs-32c5140b776922abea86ec7e599981f2d858b99a73c6b0ca51f982ad6c853de2.png", "https://health.linkwise.site/api/v1/herb-garden/art/herbs-53926a9399d021a9bf45ae7d06fc884d90597001722e50560c0eb95a5bbdb461.png", "https://health.linkwise.site/api/v1/herb-garden/art/herbs-f3a6f030c12f94f4b31165225ceaa6f3500cedea77feca4155f928142e4de7a9.png", "https://health.linkwise.site/api/v1/herb-garden/art/herbs-8dcef51281876114e5eef8234770e41b4916afc9bb19c4633b59ef1a6259d50b.png", "https://health.linkwise.site/api/v1/herb-garden/art/herbs-4a57c025e0b7f86190854d2a984815ca8293690b0990fe7606a881128f8e005e.png"]
// #ifndef MP-WEIXIN
import atlas0 from './assets/herb-stages-1-v1.png'
import atlas1 from './assets/herb-stages-2-v1.png'
import atlas2 from './assets/herb-stages-3-v1.png'
import atlas3 from './assets/herb-stages-4-v1.png'
import atlas4 from './assets/herb-stages-5-v1.png'
import atlas5 from './assets/herb-stages-6-v1.png'
import atlas6 from './assets/herb-stages-7-v1.png'
sources.splice(0,sources.length,atlas0,atlas1,atlas2,atlas3,atlas4,atlas5,atlas6)
// #endif
export function herbFrame(index,stage='material') {
 const position=HERB_CATALOG.findIndex(item=>item.sprite===index)
 if(position<0)return null
 const column=HERB_CATALOG[position].acquisition==='source'?2:stage==='seedling'?0:stage==='mature'?1:2
 return {...HERB_FRAMES[Math.floor(position/6)][position%6*3+column],src:sources[Math.floor(position/6)],row:position%6,column,columns:3,rows:6,aspect:4/3,id:HERB_CATALOG[position].id}
}
