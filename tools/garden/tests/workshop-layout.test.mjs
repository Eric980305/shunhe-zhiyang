import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {runInNewContext} from 'node:vm'
import {freshGarden,localAction,restoreGarden} from '../../../mobile/pages/herb-garden/model.js'
import * as catalog from '../../../mobile/pages/herb-garden/catalog.js'
import * as building from '../../../mobile/pages/herb-garden/pharmacy-building.js'
import * as workshop from '../../../mobile/pages/herb-garden/workshop.js'
import * as presentation from '../../../mobile/pages/herb-garden/presentation.js'
import * as pharmacy from '../../../mobile/pages/herb-garden/pharmacy-ui.js'
import {pharmacyLayout} from '../../../mobile/pages/herb-garden/pharmacy-layout.js'
import {gardenCopyMixin} from '../../../mobile/pages/herb-garden/garden-i18n.js'
import {herbUnlocked} from '../../../mobile/pages/herb-garden/growth.js'
const now=1800000000000
const act=(s,type,fields={},at=now)=>localAction(s,{type,...fields},at).state
const rich=()=>{const s=freshGarden(now);s.level=30;s.coins=100000;s.items=Object.fromEntries([...catalog.RAW_ITEMS,...catalog.RECIPES].map(i=>[i.id,1000]));s.pharmacy.level=5;return s}

test('five workshop levels expose category gains and cap both categories at four',()=>{
 const rules=building.PHARMACY_RULES
 assert.equal(rules.revision,5)
 assert.deepEqual(rules.levels.map(s=>[s.level,s.materialAreas,s.medicineAreas]),[[1,1,1],[2,2,1],[3,2,2],[4,3,3],[5,4,4]])
 assert.deepEqual(rules,JSON.parse(fs.readFileSync(new URL('../server/pharmacy-rules.json',import.meta.url))))
 let s=rich()
 for(const item of ['bohe','juhua','shanzha','biandou'])s=act(s,'start_area',{item})
 let before=structuredClone(s)
 assert.throws(()=>act(s,'start_area',{item:'gancao'}),/药材加工区已满/);assert.deepEqual(s,before)
 for(const item of ['yupingfeng','shengmai','sijunzi','case_xiangsha'])s=act(s,'start_area',{item})
 assert.equal(s.jobs.length,8);assert.equal(building.nextPharmacyStage(s),undefined)
 before=structuredClone(s);assert.throws(()=>act(s,'upgrade_pharmacy'),/最高等级/);assert.deepEqual(s,before)
 assert.throws(()=>act(s,'start_area',{item:'case_lianli',area:8}),/尚未开放/)
})

function retained(){
 const s=rich();s.pharmacy.level=6;s.pharmacy.materials={timber:2}
 const items=[...catalog.RECIPES.filter(r=>r.stage==='prepared').slice(0,6),...catalog.RECIPES.filter(r=>r.stage==='medicine').slice(0,6)]
 s.jobs=items.map((r,i)=>({id:'retained-'+i,areaId:'retained-'+i,item:r.id,count:2,collected:1,seconds:r.seconds,startedAt:now,capacity:120}))
 s.pharmacy.positions=Object.fromEntries(s.jobs.map((j,i)=>[j.id,i]));return s
}
test('retired level six refunds its construction bill once and keeps twelve batch identities and claims',()=>{
 const old=retained(),jobs=structuredClone(old.jobs),positions=structuredClone(old.pharmacy.positions)
 const restored=restoreGarden(old,now)
 assert.equal(restored.pharmacy.level,5)
 assert.deepEqual(restored.pharmacy.materials,{timber:50,stone:42,brick:40,iron:24})
 assert.deepEqual(restored.jobs,jobs);assert.deepEqual(restored.pharmacy.positions,positions)
 const again=restoreGarden(restored,now);assert.deepEqual(again.pharmacy,restored.pharmacy)
 const done=act(again,'collect_all',{},now+1000000)
 assert.equal(done.jobs.length,0)
 for(const job of jobs)assert.equal(done.items[job.item],again.items[job.item]+1)
 assert.throws(()=>act(done,'collect_all',{},now+1000000),/没有/)
})

test('all eight production cards fit above actions and tabs at short native and normal phone sizes',()=>{
 for(const [w,h,top,bottom] of [[320,568,20,0],[320,568,47,34],[390,844,47,34],[414,896,44,34]]){
  const l=pharmacyLayout(w,h,top,bottom)
  assert.ok(l.cardHeight>=44,JSON.stringify(l))
  assert.ok(l.zoneHeading+l.cardHeight*4+l.cardGap*4<=l.taskHeight+.01)
  const actionsTop=l.frameHeight*.932-l.actionHeight
  assert.ok(l.taskTop+l.taskHeight<actionsTop)
  const frameTop=top+(h-top-bottom-50-l.frameHeight)/2
  assert.ok(frameTop+l.frameHeight*.96+l.tabHeight<h-bottom)
  assert.ok(l.frameWidth<=w)
 }
})

test('the actual production component exposes eight rows and retains overflow in a separate paged view',()=>{
 const source=fs.readFileSync(new URL('../../../mobile/pages/herb-garden/GardenPharmacy.vue',import.meta.url),'utf8')
 const context={...catalog,...building,...workshop,...presentation,...pharmacy,pharmacyLayout,gardenCopyMixin,herbUnlocked,GardenBuildingsGuide:{},GardenSprite:{},GardenPharmacyArt:{},GardenMaterial:{}}
 runInNewContext(source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'').replace('export default','definition='),context)
 const d=context.definition,s=restoreGarden(retained(),now)
 const view={...d.data(),state:s,jobs:workshop.groupAreaJobs(s.jobs),now,width:320,height:568,safeTop:20,safeBottom:0,isGardenEnglish:false,artwork:{},$nextTick:fn=>fn(),$emit(){}}
 for(const [k,fn] of Object.entries(d.methods))view[k]=fn.bind(view)
 for(const [k,fn] of Object.entries(d.computed))Object.defineProperty(view,k,{get:()=>fn.call(view)})
 assert.deepEqual(Array.from(view.zones,z=>z.rows.length),[4,4])
 assert.equal(view.legacyRows.length,4);assert.equal(view.legacyPageRows.length,4)
 assert.equal(view.levelRows.length,5);assert.equal(view.levelRows[4].materialGain,1);assert.equal(view.levelRows[4].medicineGain,1)
 assert.doesNotMatch(source,/<scroll-view[^>]*class="task/)
 assert.match(source,/border-left:1px dashed/)
 assert.doesNotMatch(source,/<text class="pharmacy-status"/)
})
