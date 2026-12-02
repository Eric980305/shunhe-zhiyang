import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { gardenCopyMixin } from '../../../mobile/pages/herb-garden/garden-i18n.js'
import { runInNewContext } from 'node:vm'
import * as catalog from '../../../mobile/pages/herb-garden/catalog.js'
import * as progression from '../../../mobile/pages/herb-garden/progression.js'

const source=fs.readFileSync(new URL('../../../mobile/pages/herb-garden/GardenProgression.vue',import.meta.url),'utf8')
function fixture(){
 const context={gardenCopyMixin,...catalog,...progression,GardenTier:{},GardenBuildingsGuide:{},GardenSprite:{},GardenBadge:{}}
 runInNewContext(source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'').replace('export default','definition ='),context)
 const component=context.definition,ticks=[],emits=[]
 const state={...component.data(),view:'levels',$nextTick:fn=>ticks.push(fn),$emit:(...args)=>emits.push(args)}
 for(const [name,method]of Object.entries(component.methods))state[name]=method.bind(state)
 return {state,emits,flush(){while(ticks.length)ticks.shift()()},view(value){state.view=value;component.watch.view.call(state)}}
}

test('First help click reveals only after its source rows render; every reopen retriggers the same target',()=>{
 const view=fixture(),state=view.state
 state.toggleExperience();assert.equal(state.showExperience,true);assert.equal(state.scrollTarget,'')
 view.flush();assert.equal(state.scrollTarget,'garden-experience-help')
 state.toggleExperience();assert.equal(state.showExperience,false);assert.equal(state.scrollTarget,'')
 state.toggleExperience();assert.equal(state.scrollTarget,'');view.flush()
 assert.equal(state.scrollTarget,'garden-experience-help');assert.deepEqual(view.emits,[])
})

test('Collapsing or opening rewards cancels an outstanding help reveal without a late scroll',()=>{
 const view=fixture(),state=view.state
 state.toggleExperience();state.toggleExperience();view.flush();assert.equal(state.scrollTarget,'')
 state.toggleExperience();view.view('rewards');view.flush()
 assert.equal(state.scrollTarget,'');view.view('levels');assert.equal(state.scrollTarget,'')
 assert.deepEqual(view.emits,[])
})

test('Rapid reopen keeps only the latest reveal and the native scroll target belongs to the scroll viewport',()=>{
 const view=fixture(),state=view.state
 state.toggleExperience();state.toggleExperience();state.toggleExperience();view.flush()
 assert.equal(state.showExperience,true);assert.equal(state.scrollTarget,'garden-experience-help')
 assert.match(source,/<scroll-view[^>]*:scroll-into-view="scrollTarget"/)
 assert.match(source,/<view id="garden-experience-help" class="experience-help">/)
 assert.match(source,/@click="toggleExperience"/)
})
