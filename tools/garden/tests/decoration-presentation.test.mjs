import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import test from 'node:test'
import {garden} from './garden-fixture.mjs'
import {LIFE_RULES} from '../../../mobile/pages/herb-garden/garden-life.js'
const require=createRequire(import.meta.url)
const {PNG}=require('/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/node_modules/pngjs')
const art=new URL('../../../mobile/pages/herb-garden/assets/',import.meta.url)

test('Small vegetation remains readable at world scale without changing ownership or placement rules',()=>{
 const rules=JSON.stringify(LIFE_RULES)
 for(const [width,height] of [[320,568],[390,844],[650,1000]]){
  const {state:v}=garden();v.windowWidth=width;v.windowHeight=height;v.artwork.world='/world'
  const save=JSON.stringify(v.state),unit=v.mapSize.width/LIFE_RULES.grid.scaleX
  const grass=v.decorationSize({item:'grass'}),pot=v.decorationSize({item:'bonsai'}),flowers=v.decorationSize({item:'yellow_flowers'}),pond=v.decorationSize({item:'peach_pond'})
  assert.ok(grass>=3*unit,'Grass must occupy a readable clump in the scene')
  assert.ok(pot>grass && pot<pond,'Potted herbs must read clearly without becoming a landmark')
  assert.ok(flowers>grass && flowers<pond)
  assert.equal(JSON.stringify(v.state),save)
 }
 assert.equal(JSON.stringify(LIFE_RULES),rules)
})
test('Both new facing atlases share the herb row and preserve all eight other props pixel for pixel',()=>{
 const read=name=>PNG.sync.read(fs.readFileSync(new URL(name,art)))
 const front=read('decorations-front-v2.png'),back=read('decorations-back-v2.png')
 const row=1448*362*4
 assert.equal(front.width,1448);assert.equal(front.height,1086)
 assert.ok(front.data.subarray(0,row).equals(back.data.subarray(0,row)))
 for(const [next,old] of [[front,read('decorations-front.png')],[back,read('decorations-back.png')]]){
  assert.ok(next.data.subarray(row).equals(old.data.subarray(row)))
  assert.notDeepEqual(next.data.subarray(0,row),old.data.subarray(0,row))
  for(let column=0;column<4;column++){
   let solid=0,clear=0,bottom=0
   for(let y=0;y<362;y++)for(let x=0;x<362;x++){
    const alpha=next.data[(y*1448+column*362+x)*4+3]
    if(alpha>=128){solid++;bottom=Math.max(bottom,y)}
    if(alpha===0)clear++
   }
   assert.ok(solid>10000 && clear>10000,'Each prop must be substantial and genuinely transparent')
   assert.equal(bottom,Math.round(362*.88),'Ground contacts share the scene anchor')
  }
 }
})
