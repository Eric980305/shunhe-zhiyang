import test from 'node:test'
import assert from 'node:assert/strict'
import { NEIGHBOR_RULES, matchesNeighborRules, cropState, canStealCrop, visitPlots, neighborSummary, nextNeighbor } from '../../../mobile/pages/herb-garden/neighbors.js'

const now=1800000000000
const plot={index:5,crop:'bohe',plantedAt:now-20000,readyAt:now,harvestLeft:5,cropId:'crop-once'}

test('Crop phases distinguish growing, mature and globally stolen, including old saves',()=>{
 assert.equal(cropState({...plot,readyAt:now+1},now),'growing')
 assert.equal(cropState(plot,now),'mature'); assert.equal(canStealCrop(plot,now),true)
 for(const change of [{stolen:true},{status:'stolen'},{harvestLeft:4}]) {
  assert.equal(cropState({...plot,...change},now),'stolen')
  assert.equal(canStealCrop({...plot,...change},now),false)
 }
 assert.equal(cropState(null,now),'empty'); assert.equal(canStealCrop(null,now),false)
 assert.equal(canStealCrop({...plot,readyAt:now+1},now),false)
})

test('Public scene preserves physical snake plot positions and never mutates the projection',()=>{
 const garden={plots:[plot,{...plot,index:0,crop:'zisuye'}]}, before=JSON.stringify(garden)
 const plots=visitPlots(garden)
 assert.equal(plots.length,12); assert.equal(plots[5].crop,'bohe'); assert.equal(plots[0].crop,'zisuye')
 assert.equal(plots[3].crop,null); assert.equal(JSON.stringify(garden),before)
})

test('Neighbor list summarizes real available, growing and stolen crops without invented stock',()=>{
 const garden={plots:[plot,{...plot,index:1,readyAt:now+10000},{...plot,index:2,harvestLeft:4}]}
 assert.deepEqual(neighborSummary(garden,now),{crop:'bohe',stealable:1,growing:1,stolen:1})
 assert.deepEqual(neighborSummary({plots:[]},now),{crop:'',stealable:0,growing:0,stolen:0})
})

test('Continue visits cycles actual unique neighbors and handles a single/empty list',()=>{
 const a={id:'a'}, b={id:'b'}, c={id:'c'}
 assert.equal(nextNeighbor([a,b,c],'a'),b); assert.equal(nextNeighbor([a,b,c],'c'),a)
 assert.equal(nextNeighbor([a,a],'a'),null); assert.equal(nextNeighbor([],'a'),null)
 assert.equal(nextNeighbor([b],'a'),b)
})

test('Visiting requires explicit global-once capability, never old per-visitor theft semantics',()=>{
 assert.equal(matchesNeighborRules(NEIGHBOR_RULES),true)
 assert.equal(matchesNeighborRules(undefined),false)
 assert.equal(matchesNeighborRules({...NEIGHBOR_RULES,theft:'once-per-visitor'}),false)
})
