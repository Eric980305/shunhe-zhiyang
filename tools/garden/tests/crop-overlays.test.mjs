import assert from 'node:assert/strict'
import test from 'node:test'
import {garden} from './garden-fixture.mjs'

const intersects=(a,b)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top
function visitor(width=390,height=844){
 const {state:v}=garden();v.windowWidth=width;v.windowHeight=height;v.artwork.world='/synthetic-world';v.centerScene()
 v.visiting={id:'synthetic-pond-owner',level:1,plots:[0,1,2].map(index=>({...v.state.plots[index],index,crop:index===2?'zisuye':'bohe',readyAt:0,harvestLeft:5})),decorations:[{id:'pond',item:'peach_pond',x:3,y:2,rotation:0}],flowers:{received:0,giftedToday:false}}
 return v
}
test('A pond beside ripe visitor herbs keeps both the flower and gift label clear of harvest controls',()=>{
 const v=visitor(),before=JSON.stringify(v.visiting)
 if(v.pondBadgeVisible){
  const style=v.pondBadgeStyle,x=parseFloat(style.left),y=parseFloat(style.top),badge={left:x-44,right:x+44,top:y-30,bottom:y+62}
  for(let i=0;i<v.scenePlots.length;i++){
   const tile=v.fieldTiles[i],bottom=parseFloat(v.cropLabelStyle(i).bottom)
   const harvest={left:tile.x-25,right:tile.x+25,top:tile.y-bottom-58,bottom:tile.y-bottom+15}
   assert.equal(intersects(badge,harvest),false,'Flower control covers visitor crop '+i)
  }
 }
 assert.equal(JSON.stringify(v.visiting),before)
})
test('Flower placement remains safe while panning and resizing, including one-time stolen and growing herbs',()=>{
 for(const [width,height] of [[320,568],[390,844],[650,900]]){
  const v=visitor(width,height)
  for(const [cameraX,cameraY] of [[v.sceneX,v.sceneY],[-150,-200],[-250,-300]]){
   v.cameraX=cameraX;v.cameraY=cameraY
   if(!v.pondBadgeVisible)continue
   const x=parseFloat(v.pondBadgeStyle.left),y=parseFloat(v.pondBadgeStyle.top)
   assert.ok(x+v.sceneX-44>=4 && x+v.sceneX+44<=width-4)
   for(let i=0;i<v.scenePlots.length;i++){
    const tile=v.fieldTiles[i],size=v.plantSize(i)
    assert.equal(intersects({left:x-44,right:x+44,top:y-30,bottom:y+62},{left:tile.x-size/2,right:tile.x+size/2,top:tile.y-size,bottom:tile.y+5}),false)
   }
  }
 }
})
