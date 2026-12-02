import assert from 'node:assert/strict'
import test from 'node:test'
import { farmLayout } from '../../../mobile/pages/herb-garden/layout.js'
const vertices = t => [[t.x,t.y-t.height/2],[t.x+t.width/2,t.y],[t.x,t.y+t.height/2],[t.x-t.width/2,t.y]]
const near = (a,b) => Math.abs(a[0]-b[0])<.001 && Math.abs(a[1]-b[1])<.001

test('Twelve plots form one edge-connected field, with no separated islands', () => {
 const tiles=farmLayout(390,820,44,34)
 const seen=new Set([0]),pending=[0]
 while(pending.length){const a=pending.pop();for(let b=0;b<tiles.length;b++){
  const shared=vertices(tiles[a]).filter(v=>vertices(tiles[b]).some(w=>near(v,w)))
  if(shared.length===2 && !seen.has(b)){seen.add(b);pending.push(b)}
 }}
 assert.equal(seen.size,12)
 // Every row/column neighbor shares its full edge, not just a corner.
 for(const a of tiles)for(const b of tiles)if(Math.abs(a.row-b.row)+Math.abs(a.column-b.column)===1){
  assert.equal(vertices(a).filter(v=>vertices(b).some(w=>near(v,w))).length,2)
 }
})

test('Phone and tablet fields fit between the HUD and bottom actions', () => {
 for(const [width,height,top,bottom] of [[320,544,20,0],[360,716,24,0],[390,820,44,34],[430,908,59,34],[650,1000,24,20]]){
  for(const t of farmLayout(width,height,top,bottom)){
   assert.ok(t.x-t.width/2>=0 && t.x+t.width/2<=width)
   assert.ok(t.y-t.height/2>top+160)
   assert.ok(t.y+t.height/2<height-bottom-130)
  }
 }
})
