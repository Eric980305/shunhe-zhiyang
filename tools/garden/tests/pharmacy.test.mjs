import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { gardenCopyMixin } from '../../../mobile/pages/herb-garden/garden-i18n.js'
import { runInNewContext } from 'node:vm'
import { RECIPES } from '../../../mobile/pages/herb-garden/catalog.js'
import { freshGarden, localAction } from '../../../mobile/pages/herb-garden/model.js'
import { groupJobs, jobReady } from '../../../mobile/pages/herb-garden/workshop.js'
import { productionMaximum, productionQuote, productionMaterials, pharmacyTime } from '../../../mobile/pages/herb-garden/pharmacy-ui.js'
import {herbUnlocked} from '../../../mobile/pages/herb-garden/growth.js'
import * as catalog from '../../../mobile/pages/herb-garden/catalog.js'
import * as workshop from '../../../mobile/pages/herb-garden/workshop.js'
import * as presentation from '../../../mobile/pages/herb-garden/presentation.js'
import * as pharmacy from '../../../mobile/pages/herb-garden/pharmacy-ui.js'
import * as building from '../../../mobile/pages/herb-garden/pharmacy-building.js'

import {pharmacyLayout} from '../../../mobile/pages/herb-garden/pharmacy-layout.js'

const now = 1800000000000, recipe = RECIPES.find(item => item.id === 'bohe')
test('Product picker steps/slides/maxes real stock and submits only once without spending in the preview', () => {
 const source=fs.readFileSync(new URL('../../../mobile/pages/herb-garden/GardenPharmacy.vue',import.meta.url),'utf8')
 const context={pharmacyLayout,herbUnlocked,gardenCopyMixin,...catalog,...workshop,...presentation,...pharmacy,...building,GardenBuildingsGuide:{},GardenSprite:{},GardenPharmacyArt:{},GardenMaterial:{}}
 runInNewContext(source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'').replace('export default','definition ='),context)
 const definition=context.definition, events=[]
 const view={$nextTick:fn=>fn(),...definition.data(),state:freshGarden(now),jobs:[],now,artwork:{},blocked:false,workshopReady:true,pharmacyReady:true,width:390,height:844,safeTop:0,safeBottom:0,$emit:(...args)=>events.push(args)}
 view.state.items.raw_bohe=5
 for(const [name,method] of Object.entries(definition.methods))view[name]=method.bind(view)
 for(const [name,getter] of Object.entries(definition.computed))Object.defineProperty(view,name,{get:()=>getter.call(view)})
 view.openPicker(1);view.chooseRecipe(recipe);assert.equal(view.pickerOpen,true);assert.equal(view.selectedArea,1);assert.equal(view.areaRows.length,2);assert.equal(view.maximum,5)
 const before=JSON.stringify(view.state)
 view.step(1);assert.equal(view.quantity,2)
 view.slide({detail:{value:99}});assert.equal(view.quantity,5)
 view.produce();view.produce();view.step(-1);view.closePicker()
 assert.equal(events.length,1);assert.equal(events[0][0],'produce');assert.equal(events[0][2],5);assert.equal(events[0][3],1)
 assert.equal(view.quantity,5);assert.equal(view.pickerOpen,true)
 assert.equal(JSON.stringify(view.state),before)
 view.submitting=false;assert.equal(view.closeInner(),true);assert.equal(view.pickerOpen,false)
 view.tapJob({id:'unfinished',item:'bohe',count:10,collected:0,startedAt:now,seconds:13})
 assert.equal(view.pickerOpen,false);assert.equal(events.length,1)
 view.tapJob({id:'finished',item:'bohe',count:1,collected:0,startedAt:now-13000,seconds:13})
 assert.deepEqual(events[1],['collect','finished'])
 view.state.jobs=[{id:'area-a',areaId:'area-a',item:'bohe'},{id:'area-b',areaId:'area-b',item:'bohe'}]
 view.openPicker(0);assert.equal(view.pickerOpen,false)
})
test('Product quantities and material/time/fee previews reflect actual limiting stock', () => {
 const state = freshGarden(now); state.items.raw_bohe = 15
 assert.equal(productionMaximum(state, recipe), 15)
 assert.deepEqual(productionQuote(state, recipe, 15), { valid: true, count: 15, maximum: 15, coins: 30, milliseconds: 195000 })
 for (const count of [0,16,1.2,'', '1e1','-1']) assert.equal(productionQuote(state, recipe, count).valid, false)
 state.coins = 7; assert.equal(productionMaximum(state, recipe), 3)
 assert.equal(productionMaterials(state, recipe, 3)[0].needed, 3)
 assert.equal(pharmacyTime(19544000),'05:25:44')
 assert.equal(productionMaximum(state, RECIPES[1]),0)
 assert.equal(state.items.raw_bohe,15)
})
test('Stopping unfinished work refunds exact materials and fees while completed units remain collectable', () => {
 let state = freshGarden(now); state.items.raw_bohe = 10
 state = localAction(state, {type:'produce',item:'bohe',count:10}, now).state
 const job = state.jobs[0].id
 state = localAction(state, {type:'cancel_job',job}, now+27000).state
 assert.equal(state.coins,276); assert.equal(state.items.raw_bohe,8)
 assert.equal(state.jobs[0].count,2); assert.equal(jobReady(groupJobs(state.jobs)[0],now+27000),2)
 state = localAction(state, {type:'collect',job}, now+27000).state
 assert.equal(state.items.bohe,2); assert.equal(state.jobs.length,0); assert.equal(state.xp,6)
 const before=JSON.stringify(state)
 assert.throws(()=>localAction(state,{type:'cancel_job',job},now+27000),/任务不存在/)
 assert.equal(JSON.stringify(state),before)
})
test('Stopping a complete queue or a foreign task never returns ingredients or grants outputs', () => {
 let state=freshGarden(now);state.items.raw_bohe=1
 state=localAction(state,{type:'produce',item:'bohe'},now).state
 const before=JSON.stringify(state)
 assert.throws(()=>localAction(state,{type:'cancel_job',job:state.jobs[0].id},now+13000),/已完成/)
 assert.throws(()=>localAction(state,{type:'cancel_job',job:'another-player'},now),/不存在/)
 assert.equal(JSON.stringify(state),before)
})
