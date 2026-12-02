import test from 'node:test'
import assert from 'node:assert/strict'
import {clinicRoomGeometry,clampClinicCamera,createClinicDragGuard} from '../../../mobile/pages/herb-garden/clinic-scene.js'

test('a room has usable travel on both axes and cannot expose empty edges',()=>{
 for(const [width,height] of [[320,420],[390,696],[844,262]]){
  const room=clinicRoomGeometry(width,height)
  assert.ok(room.width>width);assert.ok(room.height>height)
  for(const x of [-10000,-3,0,10000])for(const y of [-10000,-3,0,10000]){
   const p=clampClinicCamera(x,y,width,height,room)
   assert.ok(p.x<=0&&p.x+room.width>=width)
   assert.ok(p.y<=0&&p.y+room.height>=height)
  }
 }
})
test('a pan ending over a visitor blocks its synthetic click but allows the next deliberate tap',()=>{
 let now=100;const guard=createClinicDragGuard(()=>now)
 guard.start([{clientX:180,clientY:200}]);guard.move([{clientX:230,clientY:250}]);assert.equal(guard.blocked(),true)
 guard.end();assert.equal(guard.blocked(),true)
 now+=100;assert.equal(guard.blocked(),true)
 guard.start([{clientX:140,clientY:160}]);guard.end();assert.equal(guard.blocked(),false)
})
test('a small tap jitter remains selectable; cancellation and multitouch cannot select a person',()=>{
 let now=0;const guard=createClinicDragGuard(()=>now)
 guard.start([{clientX:10,clientY:10}]);guard.move([{clientX:12,clientY:13}]);guard.end();assert.equal(guard.blocked(),false)
 guard.start([{clientX:10,clientY:10},{clientX:20,clientY:20}]);guard.end();assert.equal(guard.blocked(),true)
 now+=400;assert.equal(guard.blocked(),false)
 guard.start([{clientX:10,clientY:10}]);guard.cancel();assert.equal(guard.blocked(),true)
 now+=400;assert.equal(guard.blocked(),false)
})
test('native release coordinates catch a drag even when intermediate move events are coalesced',()=>{
 for(const keys of [['clientX','clientY'],['pageX','pageY'],['x','y']]){
  const touch=(x,y)=>({[keys[0]]:x,[keys[1]]:y})
  const guard=createClinicDragGuard(()=>100)
  guard.start([touch(180,200)]);guard.end([touch(240,260)])
  assert.equal(guard.blocked(),true,keys.join('/'))
 }
})
test('native camera changes suppress a release click without blocking programmatic layout or the next tap',()=>{
 let now=100;const guard=createClinicDragGuard(()=>now)
 guard.cameraMoved('');assert.equal(guard.blocked(),false)
 for(const source of ['touch','touch-out-of-bounds','friction']){
  guard.cameraMoved(source);assert.equal(guard.blocked(),true)
  now+=400;assert.equal(guard.blocked(),false)
 }
 guard.cameraMoved('touch');guard.start([{clientX:10,clientY:20}]);guard.end([{clientX:10,clientY:20}])
 assert.equal(guard.blocked(),false)
})
