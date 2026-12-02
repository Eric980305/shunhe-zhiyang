import test from 'node:test'
import assert from 'node:assert/strict'
import {CROPS,RECIPES,RAW_ITEMS,itemFor,PREPARED_ITEMS,MEDICINES} from '../../../mobile/pages/herb-garden/catalog.js'
import {freshGarden,localAction,restoreGarden} from '../../../mobile/pages/herb-garden/model.js'
import {herbUnlocked,GROWTH_RULES,awardBadges} from '../../../mobile/pages/herb-garden/growth.js'
import {orderAvailability} from '../../../mobile/pages/herb-garden/orders.js'
const now=1800000000000
const act=(s,type,extra={},time=now)=>localAction(s,{type,...extra},time).state
test('a prestigious badge follows the preceding ranks while historical awards stay retained',()=>{
 const s=freshGarden(now)
 CROPS.filter(c=>c.rarity==='epic').slice(0,6).forEach(c=>{s.growth.harvests[c.id]=1})
 awardBadges(s,now);assert.equal(s.growth.badges['epic-herbs-6'],undefined)
 CROPS.filter(c=>c.rarity==='rare').slice(0,3).forEach(c=>{s.growth.harvests[c.id]=1})
 awardBadges(s,now+1)
 for(const id of ['rare-herbs-1','rare-herbs-3','epic-herbs-6'])assert.equal(s.growth.badges[id],now+1)
})
test('fresh harvest stays raw, processing consumes it once, and old prepared stock remains usable',()=>{
 let s=freshGarden(now);s.items.bohe=3
 s=act(s,'harvest',{plot:0},now+8000)
 assert.equal(s.items.raw_bohe,5);assert.equal(s.items.bohe,3)
 assert.equal(restoreGarden(s,now+8000).items.bohe,3)
 s=act(s,'start_area',{item:'bohe',count:2,area:0},now+8000)
 assert.equal(s.items.raw_bohe,3);assert.equal(s.items.bohe,3)
 s=act(s,'collect_all',{},now+60000)
 assert.equal(s.items.bohe,5);assert.equal(s.items.raw_bohe,3)
 assert.throws(()=>act(s,'collect_all',{},now+60000))
})
test('medicine needs prepared stock; raw stock cannot bypass the material workshop',()=>{
 let s=freshGarden(now);s.level=30;s.coins=10000;s.items={raw_huangqi:20,raw_baizhu:20,raw_fangfeng:20}
 assert.throws(()=>act(s,'start_area',{item:'yupingfeng',area:0}))
 s.items={huangqi:2,baizhu:2,fangfeng:1}
 assert.equal(act(s,'start_area',{item:'yupingfeng',area:0}).jobs[0].item,'yupingfeng')
})
test('learning opens both cultivation and corresponding preparation without awarding farm learning',()=>{
 const s=freshGarden(now);s.growth.learned=['dihuang']
 assert.equal(herbUnlocked(itemFor('raw_dihuang'),s),true)
 assert.equal(herbUnlocked(itemFor('dihuang'),s),true)
 assert.equal(CROPS.length,80);assert.equal(MEDICINES.length,11)
 assert.ok(PREPARED_ITEMS.every(i=>i.ingredients))
 for(const r of RECIPES)for(const id of Object.keys(r.ingredients))assert.ok(itemFor(id),r.id+':'+id)
})
test('existing plant harvest stock remains processable; neither it nor prepared plant materials are direct purchases',()=>{
 let s=freshGarden(now);s.level=30;s.coins=10000
 assert.throws(()=>act(s,'buy_supply',{item:'prepared_muxiang'}))
 assert.throws(()=>act(s,'buy_supply',{item:'source_muxiang',count:2}));s.items.source_muxiang=2
 assert.equal(s.items.source_muxiang,2);assert.equal(s.items.prepared_muxiang,undefined)
 s=act(s,'start_area',{item:'prepared_muxiang',area:0,count:2})
 assert.equal(s.items.source_muxiang,0)
 s=act(s,'cancel_job',{job:s.jobs[0].id})
 assert.equal(s.items.source_muxiang,2)
})
test('all six badge paths have three reachable ranks and order gates match advertised levels',()=>{
 for(const kind of new Set(GROWTH_RULES.badges.map(b=>b.kind))){const family=GROWTH_RULES.badges.filter(b=>b.kind===kind);assert.equal(family.length,3);assert.deepEqual(family.map(b=>b.rarity),['common','rare','epic'])}
 assert.equal(Math.max(...GROWTH_RULES.badges.filter(b=>b.kind==='learned').map(b=>b.threshold)),39)
 for(const [level,expected] of [[4,[true,false,false]],[5,[true,true,false]],[11,[true,true,false]],[12,[true,true,true]]]){const s=freshGarden(now);s.level=level;s.growth.learned=CROPS.map(c=>c.id);assert.deepEqual(orderAvailability(s).map(t=>t.available),expected)}
 assert.equal(RAW_ITEMS.filter(i=>i.acquisition==='source').length,7)
})
