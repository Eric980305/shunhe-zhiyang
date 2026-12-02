import assert from 'node:assert/strict'
import test from 'node:test'
import {garden} from './garden-fixture.mjs'
import {spotlightLayout} from '../../../mobile/pages/herb-garden/guide-layout.js'

test('The guide highlights actual operation targets one at a time without running a game action',()=>{
 const {state:v}=garden(),queries=[];v.visible=true
 v.measureGuideTarget=(selector,done)=>{queries.push(selector);done({left:60,top:220,width:44,height:44})}
 const before=JSON.stringify(v.state),camera={x:v.sceneX,y:v.sceneY};v.openGuide()
 assert.equal(v.guideOpen,true);assert.equal(v.guidePending,false)
 assert.deepEqual(queries,['.guide-plot-target']);assert.equal(v.guideRect.left,60)
 v.nextGuide();assert.equal(queries.at(-1),'.guide-harvest-target')
 v.previousGuide();assert.equal(queries.at(-1),'.guide-plot-target')
 for(let i=0;i<v.guideCount;i++)v.nextGuide()
 assert.equal(v.guideOpen,false);assert.equal(v.sceneX,camera.x);assert.equal(v.sceneY,camera.y)
 assert.equal(JSON.stringify(v.state),before)
})
test('Late target measurements cannot move the highlight onto a later step or a closed guide',()=>{
 const {state:v}=garden(),pending=[];v.visible=true;v.measureGuideTarget=(selector,done)=>pending.push(done)
 v.openGuide();assert.equal(v.guidePending,true);v.nextGuide();assert.equal(v.guideIndex,0)
 const old=pending.shift();v.positionGuideStep();old({left:5,top:9,width:50,height:30});assert.equal(v.guideRect,null)
 const current=pending.shift();v.dismissGuide();current({left:5,top:9,width:50,height:30});assert.equal(v.guideOpen,false);assert.equal(v.guideRect,null)
})
test('A planted garden explains its existing herb instead of pointing at a nonexistent plus',()=>{
 const {state:v}=garden();v.visible=true
 for(let i=0;i<3;i++)v.state.plots[i].crop='bohe'
 v.measureGuideTarget=(selector,done)=>done({left:60,top:220,width:44,height:44})
 v.openGuide();assert.match(v.guideStep.text,/药材/);assert.doesNotMatch(v.guideStep.text,/高亮的＋/)
 v.dismissGuide()
})
test('Small and large screen callouts stay clear of the current highlight and safe edges',()=>{
 for(const [width,height,top,bottom] of [[320,568,28,8],[390,844,52,42],[650,900,52,42]]){
  for(const rect of [{left:width/2-22,top:height*.44,width:44,height:44},{left:width-75,top:height-bottom-78,width:63,height:64},{left:20,top:100,width:width-40,height:height*.23},{left:20,top:height*.56,width:width-40,height:height*.23}]){
   const layout=spotlightLayout(rect,{width,height,top,bottom}),{hole,card}=layout
   assert.ok(card.left>=0 && card.left+card.width<=width)
   assert.ok(card.top>=top && card.top+card.height<=height-bottom)
   assert.ok(card.top+card.height<=hole.top || card.top>=hole.top+hole.height)
   assert.equal(layout.shades.length,4);assert.ok(layout.shades.every(r=>r.width>=0 && r.height>=0))
  }
 }
})
test('Missing measurements keep the whole screen covered and offer retry without advancing',()=>{
 const {state:v}=garden();v.visible=true;let calls=0;v.measureGuideTarget=(selector,done)=>{calls++;done(null)}
 v.openGuide();assert.equal(calls,2);assert.match(v.guideError,/重试/);assert.equal(v.guideRect,null)
 v.nextGuide();assert.equal(v.guideIndex,0);assert.equal(v.guideLayout.hole,null)
 v.measureGuideTarget=(selector,done)=>done({left:80,top:220,width:44,height:44});v.positionGuideStep();assert.equal(v.guideError,'');v.nextGuide();assert.equal(v.guideIndex,1)
 v.dismissGuide()
})
test('Guide controls preserve the save and block resource actions while manual replay respects automatic once status',async()=>{
 const {state:v,account}=garden();v.visible=true;account.user={id:'spotlight-replay'};v.mode='online';v.acceptGuideStatus({version:1,seen:true});v.showFirstGuide();assert.equal(v.guideOpen,false)
 const before=JSON.stringify(v.state);v.openGuide();assert.equal(await v.act({type:'buy',item:'bohe',count:1}),false)
 v.dismissGuide();v.showFirstGuide();assert.equal(v.guideOpen,false);assert.equal(JSON.stringify(v.state),before)
})
test('A pending transaction cannot acknowledge a guide that has never opened',async()=>{
 let requests=0;const f=garden(async()=>{requests++;return {onboarding:{version:1,seen:true}}},{booted:false}),v=f.state
 f.account.user={id:'spotlight-pending-first'};v.visible=true;v.entry.revealed=true;v.mode='online';v.acceptGuideStatus({version:1,seen:false});v.pendingCommand={id:'uncertain',action:{type:'buy',item:'bohe',count:1}}
 v.showFirstGuide();await new Promise(setImmediate);assert.equal(v.guideOpen,false);assert.equal(v.guidePresented,false);assert.equal(requests,0)
 v.pendingCommand=null;v.showFirstGuide();await new Promise(setImmediate);assert.equal(v.guideOpen,true);assert.equal(requests,1);v.dismissGuide()
})
test('Building steps remove overlapping HUD controls and restore them for footer steps and completion',()=>{
 const {state:v}=garden();v.visible=true;v.openGuide();v.nextGuide();assert.equal(v.hiddenGardenUI,false)
 v.nextGuide();assert.equal(v.guideStep.id,'pharmacy');assert.equal(v.hiddenGardenUI,true)
 v.nextGuide();assert.equal(v.guideStep.id,'orders');assert.equal(v.hiddenGardenUI,true)
 v.nextGuide();assert.equal(v.guideStep.id,'edit');assert.equal(v.hiddenGardenUI,false)
 v.dismissGuide();assert.equal(v.hiddenGardenUI,false)
})
