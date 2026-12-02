import { LIFE_RULES, ensureGardenLife, decorationFor, decorationCells, lifePoint, lifeCell, freeLifeCell, placementValid, firstDecorationSpace, timeSinceVisit, ingotExchangeQuote, coinExchangeQuote, currencyText } from './garden-life.js'
const recallCallbacks = new WeakMap()
// Artwork proportions belong to the scene, not the authoritative ownership,
// footprint or currency rules. Keep existing saves and placement cells intact.
const decorationVisualScale = {grass:3.2,yellow_flowers:3.6,bonsai:3.5,white_flowers:3.6,bamboo_fence:4.1,drying_rack:4.6,lantern_rack:4.3,gourd_rock:5.8,peach_tree:4.9,peach_pond:6,tea_seat:5.8,herb_bench:4.6}
const rectanglesOverlap=(a,b)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top
function flowerBadgePosition(anchor,obstacles,bounds,visitor){
 const offsets=[[0,0]]
 for(const distance of [48,80,112,144])offsets.push([distance,0],[-distance,0],[0,-distance],[distance,-distance],[-distance,-distance],[0,distance],[distance,distance],[-distance,distance])
 for(const [dx,dy] of offsets){
  const x=anchor.x+dx,y=anchor.y+dy,rect={left:x-44,right:x+44,top:y-30,bottom:y+(visitor?62:30)}
  if(rect.left<bounds.left || rect.right>bounds.right || rect.top<bounds.top || rect.bottom>bounds.bottom)continue
  if(!obstacles.some(obstacle=>rectanglesOverlap(rect,obstacle)))return {x,y}
 }
 return null
}
export const lifeData = () => ({ exchangeOpen:false, exchangeDirection:'ingots', exchangeQuantity:'1', recallDialog:null, editingGarden:false, hiddenGardenUI:false, decorationTab:'all', decorationDraft:null, decorationDrag:null, serverLifeReady:false, peachTab:'visitors', peachPage:1, peachPages:1, peachTotal:0, peachVisitors:[], peachLoading:false, peachError:'', peachToken:0 })
export const lifeComputed = {
 lifeReady() { return this.mode !== 'online' || this.serverLifeReady },
 decorationLayout() { return this.state.decorations || { bag:{},placed:[],revision:0 } },
 sceneDecorations() { return this.visiting ? this.visiting.decorations || [] : this.decorationLayout.placed },
 decorationCatalog() { return LIFE_RULES.items.filter(i => this.decorationTab === 'all' || i.category === this.decorationTab) },
 decorationValid() { const d=this.decorationDraft;return !!d && placementValid(this.decorationLayout,decorationFor(d.item),d.x,d.y,d.rotation,d.id) },
 placementGrid() { const cells=[];for(let x=LIFE_RULES.grid.min;x<LIFE_RULES.grid.size;x++)for(let y=LIFE_RULES.grid.min;y<LIFE_RULES.grid.size;y++)if(freeLifeCell(x,y))cells.push({x,y});return cells },
 ingotQuote() { return this.exchangeDirection==='coins'?coinExchangeQuote(this.state.ingots || 0,this.exchangeQuantity,this.state.coins):ingotExchangeQuote(this.state.coins,this.exchangeQuantity) },
 draftCells() { const d=this.decorationDraft;return d ? decorationCells(decorationFor(d.item),d.x,d.y,d.rotation) : [] },
 flowerCount() { return this.visiting ? this.visiting.flowers?.received || 0 : this.state.peach?.received || 0 },
 pondPlacement() { return this.sceneDecorations.find(p=>p.item === 'peach_pond') },
 cropProtectedRects() { return this.scenePlots.map((plot,index)=>{
  const tile=this.fieldTiles[index],size=plot.crop?this.plantSize(index):0,bottom=plot.crop?parseFloat(this.cropLabelStyle(index).bottom):0
  const half=Math.max(tile.width/2+6,size/2+6,plot.crop?(this.visiting?31:80):0)
  return {left:tile.x-half,right:tile.x+half,top:tile.y-Math.max(size,bottom+(this.visiting?64:28))-8,bottom:tile.y+tile.width/4+8}
 }) },
 pondBadgePosition() {
  const p=this.pondPlacement;if(!p)return null
  const item=decorationFor(p.item),w=p.rotation%2?item.depth:item.width,d=p.rotation%2?item.width:item.depth,point=lifePoint(p.x+(w-1)/2,p.y+(d-1)/2)
  return flowerBadgePosition({x:point.x*this.mapSize.width,y:point.y*this.mapSize.height-48},this.cropProtectedRects,{left:4-this.sceneX,right:this.worldWidth-4-this.sceneX,top:this.overlayTop+30-this.sceneY,bottom:this.windowHeight-this.safeBottom-(this.hiddenGardenUI?65:145)-this.sceneY},!!this.visiting)
 },
 pondBadgeStyle() { const p=this.pondBadgePosition;return p?{left:p.x+'px',top:p.y+'px'}:{} },
 pondBadgeVisible() { return !!this.pondBadgePosition },
 flowerRewards() { return LIFE_RULES.rewards },
 nextFlowerReward() { return LIFE_RULES.rewards.find(r=>!(this.state.peach?.claimed || []).includes(r.flowers)) },
 canGiftFlower() { return this.mode === 'online' && this.serverLifeReady && !!this.visiting && this.state.public && !this.visiting.flowers?.giftedToday && !this.visitStale && !this.visitLoading && !this.blocked },
 decorationToolbarStyle() { const d=this.decorationDraft;if(!d)return {};const p=lifePoint(d.x,d.y);const width= d.id ? 184 : 140;const left=Math.max(4,Math.min(this.worldWidth-width-4,p.x*this.mapSize.width+this.sceneX-width/2));const top=Math.max(this.overlayTop+38,Math.min(this.windowHeight-280,p.y*this.mapSize.height+this.sceneY-this.decorationSize(d)*.85-58));return {left:left+'px',top:top+'px'} }
}
export const lifeMethods = {
 decorationFor,timeSinceVisit,currencyText,
 openIngotExchange(direction='ingots') { if(this.blocked || !this.lifeReady || this.visiting)return;this.exchangeDirection=LIFE_RULES.currency.exchangeDirections.includes(direction)?direction:'ingots';this.exchangeQuantity='1';this.exchangeOpen=true },
 setExchangeDirection(direction) { if(this.blocked || !LIFE_RULES.currency.exchangeDirections.includes(direction))return;this.exchangeDirection=direction;this.exchangeQuantity='1' },
 closeIngotExchange() { if(!this.blocked)this.exchangeOpen=false },
 async confirmIngotExchange() { if(this.blocked || !this.ingotQuote.valid)return;const epoch=this.epoch;const ok=await this.act({type:this.exchangeDirection==='coins'?'exchange_coins':'exchange_ingots',count:this.ingotQuote.count,currency:this.exchangeDirection});if(ok && epoch===this.epoch)this.exchangeOpen=false },
 confirmRecallDialog(options) { recallCallbacks.set(this,options.success);this.recallDialog={title:options.title,content:options.content} },
 async confirmRecallDecision(confirm) { const callback=recallCallbacks.get(this);recallCallbacks.delete(this);this.recallDialog=null;if(callback)await callback({confirm}) },
 decorationSize(p) { return Math.max(35,this.mapSize.width/40*(decorationVisualScale[p.item] || decorationFor(p.item).scale)) },
 decorationStyle(p) { const point=lifePoint(p.x,p.y),size=this.decorationSize(p),item=decorationFor(p.item),width=p.rotation%2?item.depth:item.width,depth=p.rotation%2?item.width:item.depth,center=lifePoint(p.x+(width-1)/2,p.y+(depth-1)/2);return {left:center.x*this.mapSize.width-size/2+'px',top:center.y*this.mapSize.height-size*.88+'px',width:size+'px',height:size+'px',zIndex:Math.round(100+point.y*100)} },
 placementCellStyle(p) { const point=lifePoint(p.x,p.y),unit=this.mapSize.width/40;return {left:point.x*this.mapSize.width+'px',top:point.y*this.mapSize.height+'px',width:unit*1.414+'px',height:unit*1.414+'px'} },
 async startGardenEdit() {
  if(this.blocked || this.visiting)return
  if(!this.lifeReady){this.announce('药园布置正在更新，请稍后再来。');return}
  ensureGardenLife(this.state);this.closePanel();this.editingGarden=true;this.hiddenGardenUI=false;this.decorationDraft=null;this.centerGardenSpace()
 },
 centerGardenSpace(p={x:17,y:9}) { const q=lifePoint(p.x,p.y);this.moveScene({detail:{x:this.worldWidth*.5-q.x*this.mapSize.width,y:this.windowHeight*.48-q.y*this.mapSize.height}}) },
 finishGardenEdit() { if(this.blocked)return;const camera={x:this.sceneX,y:this.sceneY};this.editingGarden=false;this.decorationDraft=null;this.decorationDrag=null;this.restoreHomeScene(camera) },
 selectDecoration(id) {
  if(this.blocked)return
  const item=decorationFor(id),placed=this.decorationLayout.placed.filter(p=>p.item===id).length
  if(!(this.decorationLayout.bag[id]>0)){this.announce(item.reward?'收到'+item.reward+'朵桃花后可领取这件装饰。':'先用元宝购入，再从编辑包放置。');return}
  if(placed>=item.limit){this.announce('这件装饰已到放置上限。');return}
  const position=firstDecorationSpace(this.decorationLayout,item)
  if(!position){this.announce('没有足够的空地，请先移动或收回其他装饰。');return}
  this.decorationDraft={id:'',item:id,...position,rotation:0,layoutRevision:this.decorationLayout.revision};this.centerGardenSpace(position)
 },
 selectPlacedDecoration(p) {
  if(!this.editingGarden){if(this.sceneTapBlocked())return;if(p.item==='peach_pond')this.openPeach();else if(!this.visiting && decorationFor(p.item).category==='production')this.openBuilding({panel:'pharmacy'});return}
  if(this.blocked || this.sceneTapBlocked())return
  this.decorationDraft={...p,layoutRevision:this.decorationLayout.revision};this.centerGardenSpace(p)
 },
 async buyDecoration(id) { if(this.blocked)return;await this.act({type:'buy_decoration',item:id,currency:'ingots',layoutRevision:this.decorationLayout.revision}) },
 cancelDecoration() { if(!this.blocked)this.decorationDraft=null },
 rotateDecoration() { if(this.decorationDraft && !this.blocked)this.decorationDraft.rotation=(this.decorationDraft.rotation+1)%4 },
 async confirmDecoration() {
  const draft=this.decorationDraft;if(!draft || this.blocked || !this.decorationValid)return
  const ok=await this.act({type:'place_decoration',item:draft.item,...(draft.id?{instance:draft.id}:{}),x:draft.x,y:draft.y,rotation:draft.rotation,layoutRevision:draft.layoutRevision})
  if(ok && this.decorationDraft===draft)this.decorationDraft=null
 },
 async recallDecoration() { const d=this.decorationDraft;if(!d?.id || this.blocked)return;const ok=await this.act({type:'recall_decoration',instance:d.id,layoutRevision:d.layoutRevision});if(ok)this.decorationDraft=null },
 recallAllDecorations() {
  if(this.blocked || !this.decorationLayout.placed.length)return
  const epoch=this.epoch,revision=this.decorationLayout.revision
  this.confirmRecallDialog({title:'收回全部装饰',content:'将药园中所有装饰收回编辑包？药田、药材和生产进度会保留。',confirmText:'确定收回',cancelText:'取消',success:async r=>{if(r.confirm && epoch===this.epoch && this.editingGarden && !this.blocked && await this.act({type:'recall_decorations',layoutRevision:revision}))this.decorationDraft=null}})
 },
 lifeMapTap(event) { if(!this.editingGarden || !this.decorationDraft || this.blocked)return;const p=event?.changedTouches?.[0] || event?.touches?.[0];if(p)this.moveDecorationPoint(p) },
 moveDecorationPoint(p) { const cell=lifeCell(((p.clientX ?? p.pageX)-this.sceneX)/this.mapSize.width,((p.clientY ?? p.pageY)-this.sceneY)/this.mapSize.height);this.decorationDraft.x=cell.x;this.decorationDraft.y=cell.y },
 beginDecorationDrag() { if(this.editingGarden && this.decorationDraft && !this.blocked)this.decorationDrag=true },
 moveDecorationDrag(event) { if(this.decorationDrag && !this.blocked && event.touches?.[0])this.moveDecorationPoint(event.touches[0]) },
 endDecorationDrag() { this.decorationDrag=null;this.sceneDragUntil=Date.now()+200 },
 toggleGardenUI() { this.closeSeedPicker();this.hiddenGardenUI=!this.hiddenGardenUI },
 async openPeach() {
  if(this.editingGarden || this.blocked || this.sceneTapBlocked())return
  if(this.visiting){await this.giveFlower();return}
  this.peachTab='visitors';this.panel='peach';this.peachError='';if(this.mode==='online')await this.refreshOwnGarden();if(this.panel==='peach')this.loadPeachVisitors(1)
 },
 async loadPeachVisitors(page=1) {
  if(this.mode!=='online' || !this.serverLifeReady){this.peachVisitors=[];this.peachTotal=0;this.peachPages=1;this.peachError=this.mode==='online'?'桃花潭正在更新，请稍后再来。':'登录云端药园后，可接收桃花并查看来访记录。';return}
  const epoch=this.epoch,owner=this.user?.id,token=++this.peachToken;this.peachLoading=true;this.peachError=''
  try{const result=await this.neighborRequest('/herb-garden/peach-visitors?page='+page);if(epoch!==this.epoch || owner!==this.user?.id || token!==this.peachToken || this.panel!=='peach')return;this.peachVisitors=result.visitors;this.peachPage=result.page;this.peachPages=result.pages;this.peachTotal=result.total}
  catch(error){if(epoch===this.epoch && token===this.peachToken)this.peachError=error.message || '来访记录暂时未能加载。'}
  finally{if(token===this.peachToken)this.peachLoading=false}
 },
 async giveFlower() {
  if(!this.canGiftFlower){this.announce(this.visiting?.flowers?.giftedToday?'今天已送过桃花，明天再来。':'请先登录并加入邻里互动，才能赠花。');return}
  const target=this.visiting.id
  const ok=await this.act({type:'give_flower',target})
  if(this.visiting?.id===target)await this.refreshVisit(true)
  return ok
 },
 async recordGardenVisit(id) { if(!this.serverLifeReady)return;try{await this.neighborRequest('/herb-garden/neighbors/'+encodeURIComponent(id)+'/visits',{method:'POST'})}catch{/* Visits carry no rewards; a failed record never blocks entering the garden. */} },
 async claimFlowerReward(threshold) { if(!this.blocked)await this.act({type:'claim_flowers',threshold}) },
 resetGardenLifeUI() { this.exchangeOpen=false;this.exchangeDirection='ingots';this.exchangeQuantity='1';recallCallbacks.delete(this);this.recallDialog=null;this.finishGardenEdit();this.editingGarden=false;this.decorationDraft=null;this.hiddenGardenUI=false;this.peachToken++;this.peachLoading=false;this.peachVisitors=[];this.peachError='';this.serverLifeReady=false;this.centerScene() }
}
