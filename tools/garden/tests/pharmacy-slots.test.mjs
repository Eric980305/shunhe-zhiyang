import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { freshGarden, localAction, restoreGarden } from '../../../mobile/pages/herb-garden/model.js'
import { pharmacyAreaRows, pharmacyPositions, pharmacyAreaFree, PHARMACY_RULES } from '../../../mobile/pages/herb-garden/pharmacy-building.js'
const now=1800000000000
const rich=()=>Object.assign(freshGarden(now),{coins:10000,items:{raw_bohe:1000,raw_juhua:1000},level:12})
const act=(state,type,fields={},at=now)=>localAction(state,{type,...fields},at).state

test('Every unlocked area is a visible fixed card, including both initially empty areas',()=>{
 let state=rich()
 assert.deepEqual(pharmacyAreaRows(state).map(row=>[row.index,row.job]),[[0,null],[1,null]])
 state=act(state,'start_area',{area:1,item:'bohe',count:10})
 let rows=pharmacyAreaRows(state)
 assert.equal(rows.length,2);assert.equal(rows[0].job,null);assert.equal(rows[1].job.count,10)
 assert.equal(pharmacyAreaFree(state,0),true);assert.equal(pharmacyAreaFree(state,1),false)
 const id=rows[1].job.id
 state.pharmacy.level=2 // Two material stations after the documented expansion.
 state=act(state,'start_area',{area:0,item:'bohe',count:1})
 const first=pharmacyAreaRows(state)[0].job.id
 state=act(state,'collect',{job:first},now+13000)
 rows=pharmacyAreaRows(state);assert.equal(rows[0].job,null);assert.equal(rows[1].job.id,id)
 state=act(state,'collect',{job:id},now+26000)
 assert.equal(pharmacyAreaRows(state)[1].job.collected,2)
 state=act(state,'cancel_job',{job:id},now+26000)
 assert.deepEqual(pharmacyAreaRows(state).map(row=>row.job),[null,null,null])
 state=act(state,'start_area',{area:1,item:'juhua',count:2},now+26000)
 assert.equal(pharmacyAreaRows(state)[0].job,null);assert.equal(pharmacyAreaRows(state)[1].job.item,'juhua')
 assert.equal(state.pharmacy.positions[id],undefined)
})

test('Occupied, locked and invalid selected areas reject without debiting currency or ingredients',()=>{
 let state=rich();state=act(state,'start_area',{area:1,item:'bohe',count:2})
 const before=structuredClone(state)
 for(const area of [-1,2,12,1.5,'0',true]) assert.throws(()=>act(state,'start_area',{area,item:'bohe'}),/尚未开放/)
 assert.throws(()=>act(state,'start_area',{area:1,item:'bohe'}),/占用/)
 assert.deepEqual(state,before)
 state.pharmacy.level=2
 state=act(state,'start_area',{item:'bohe'})
 assert.equal(pharmacyAreaRows(state)[0].job.count,1)
 assert.equal(pharmacyAreaRows(state)[1].job.count,2)
})

test('Upgrading appends empty areas without moving the running batch or changing its clock',()=>{
 let state=rich();state=act(state,'start_area',{area:1,item:'bohe',count:120})
 const job=structuredClone(state.jobs[0]), positions=structuredClone(state.pharmacy.positions)
 state.pharmacy.materials={...PHARMACY_RULES.levels[1].cost}
 state=act(state,'upgrade_pharmacy')
 assert.deepEqual(state.jobs,[job]);assert.deepEqual(state.pharmacy.positions,positions)
 const rows=pharmacyAreaRows(state)
 assert.equal(rows.length,3);assert.equal(rows[0].job,null);assert.equal(rows[1].job.id,job.id);assert.equal(rows[2].job,null)
})

test('Legacy overflow and parallel batches migrate positions without editing their original records',()=>{
 const old=rich();delete old.pharmacy
 old.jobs=['bohe','juhua','shanzha'].map((item,index)=>({id:'old-'+index,item,count:100,collected:1,startedAt:now-25000,seconds:13}))
 old.jobs.push({...old.jobs[0],id:'parallel',count:3,collected:0})
 let state=restoreGarden(old,now)
 assert.deepEqual(state.jobs,old.jobs);assert.equal(state.pharmacy.level,1)
 let rows=pharmacyAreaRows(state)
 assert.equal(rows.length,3);assert.equal(rows[2].legacy,true);assert.equal(rows[0].job.batches.length,2)
 assert.deepEqual(pharmacyPositions(state),{'legacy:bohe':0,'legacy:juhua':1,'legacy:shanzha':2})
 state=act(state,'collect',{job:'old-0'},now+10000000)
 rows=pharmacyAreaRows(state)
 assert.equal(rows[0].job,null);assert.equal(rows[1].job.item,'juhua');assert.equal(rows[2].job.item,'shanzha')
 state.items.huangqi=10;state.items.baizhu=10;state.items.fangfeng=10
 assert.throws(()=>act(state,'start_area',{area:0,item:'bohe'}),/药材加工区已满/)
 state=act(state,'start_area',{area:0,item:'yupingfeng'})
 assert.equal(pharmacyAreaRows(state)[2].job.item,'shanzha')
})

test('Construction artwork uses four real raster cells across requirements, shop and confirmation',()=>{
 const root=new URL('../../../mobile/pages/herb-garden/',import.meta.url)
 const material=fs.readFileSync(new URL('GardenMaterial.vue',root),'utf8')
 assert.match(material, /\['timber', 'stone', 'brick', 'iron'\]/)
 assert.match(material, /:columns="2" :rows="2"/)
 const manifest=JSON.parse(fs.readFileSync(new URL('artwork-manifest.json',root)))
 const bytes=fs.readFileSync(new URL('assets/'+manifest.materials.file,root))
 assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(bytes[25],6)
 const page=fs.readFileSync(new URL('garden.vue',root),'utf8'),pharmacy=fs.readFileSync(new URL('GardenPharmacy.vue',root),'utf8')
 assert.match(page, /<GardenMaterial v-if="tile.kind==='materials'" :src="artwork.materials" :item="tile.id"/)
 assert.match(page, /<GardenMaterial :src="artwork.materials" :item="purchaseItem.id"/)
 assert.match(pharmacy, /<GardenMaterial :src="artwork.materials" :item="row.item.id"/)
})
