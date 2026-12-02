// Entry readiness and one-time, account-scoped instructions. No game-resource writes.
import {spotlightLayout,validGuideRect} from './guide-layout.js'
import {recordFromPairs} from './runtime-compat.js'
import {createArtworkRequest} from './artwork-cache.js'
import {observeGardenNetwork} from './entry-network.js'
import {ATLAS_ARTWORK_KEYS} from './atlas-artwork.js'
import {CLINIC_ARTWORK_KEYS} from './clinic-artwork.js'
const entryArtworkRequests=new WeakMap(),entryNetworks=new WeakMap()
export const ENTRY_ARTWORK_KEYS = ['scene','sprites','world','icons','ground','pharmacyPanels','pharmacyControls','materials','tiers','visitors','decorationsFront','decorationsBack','peachBlossom',...ATLAS_ARTWORK_KEYS,...CLINIC_ARTWORK_KEYS]
export const GUIDE_STEPS = [
 {id:'plant',target:'.guide-plot-target',title:'种下第一株药苗',text:'单指拖动画面寻找药田。点高亮的＋，选择药苗种下，苗旁会显示成熟倒计时。'},
 {id:'harvest',target:'.guide-harvest-target',title:'成熟后，一键收获',text:'药材成熟后，点这里收进背包。暂未成熟时，收获按钮会保持浅色。'},
 {id:'pharmacy',target:'.guide-pharmacy-target',title:'在本草药坊加工',text:'这里是本草药坊。点空闲加工区的＋，选择产物与数量，制作好后再领取。'},
 {id:'orders',target:'.guide-orders-target',title:'按药堂清单备货',text:'这里接药堂订单，按单交付可得铜钱、元宝和历练。右上角的余额可以点击兑换。'},
 {id:'edit',target:'.guide-edit-target',title:'布置自己的药园',text:'点这里进入编辑模式，放置、移动、旋转或收回装饰。绿色区域可以确认放置。'},
 {id:'neighbors',target:'.guide-neighbors-target',title:'拜访药友，收集桃花',text:'点这里拜访药友、偷取成熟药材。桃花潭可以赠花、收花，并按数量领取奖励。'}
]
export const entryData = (weights={}) => ({
 entry:{revealed:false,sceneMounted:false,sceneLoaded:'',renderPending:false,dataReady:false,dataError:'',images:{},decoded:{},failed:[],assetToken:0,renderToken:0,timedOut:false,offline:false,networkPaused:false,networkChecking:false,retrying:false,recoveryAttempts:0,recoveryRequested:false,weights:recordFromPairs(ENTRY_ARTWORK_KEYS.map(k=>[k,weights[k] || 1]))},
 entryTimer:null,entryRecoveryTimer:null,artworkLanguage:'',sessionRestoring:false,guideOpen:false,guideIndex:0,guideSeenServer:false,guideServerReady:false,guidePresented:false,guideSyncOwner:null,guideSyncToken:0,guideRect:null,guidePending:false,guideError:'',guideToken:0,guideSavedCamera:null
})
export const entryComputed = {
 entryReady(){return this.entry.revealed},
 entrySceneSources(){return this.entry.sceneMounted && this.sceneImage ? [{src:this.sceneImage,token:this.entry.renderToken}] : []},
 entrySources(){return ENTRY_ARTWORK_KEYS.filter(k=>this.entry.images[k]?.ready && this.artwork[k]).map(key=>({key,src:this.artwork[key],token:this.entry.assetToken}))},
 entryPercent(){
  if(this.entry.revealed)return 100
  const total=ENTRY_ARTWORK_KEYS.reduce((n,k)=>n+this.entry.weights[k],0)
  const loaded=ENTRY_ARTWORK_KEYS.reduce((n,k)=>n+this.entry.weights[k]*(this.entry.images[k]?.progress || 0),0)/total
  const decoded=ENTRY_ARTWORK_KEYS.filter(k=>this.artwork[k] && this.entry.decoded[k]===this.artwork[k]).length/ENTRY_ARTWORK_KEYS.length
  return Math.min(99,Math.floor((this.entry.dataReady?20:0)+60*loaded+20*decoded))
 },
 entryError(){if(this.entry.offline)return '';return this.entry.dataError || (this.artworkLoading?'':this.entry.failed.length?'部分药园图片未能加载，请重试。':this.entry.timedOut?'加载时间较长，请检查网络后重试。':'')},
 entryCaption(){
  if(this.entry.offline)return '网络已断开，联网后会自动重新加载。'
  if(this.entryError)return '药园还未准备好'
  if(this.sessionRestoring)return '正在连接药园…'
  if(this.artworkLoading && (this.entry.retrying || this.entry.recoveryAttempts))return '网络较慢，正在自动重试…'
  const n=ENTRY_ARTWORK_KEYS.filter(k=>this.entry.images[k]?.ready).length
  if(n<ENTRY_ARTWORK_KEYS.length)return '正在加载药园图片（'+n+'/'+ENTRY_ARTWORK_KEYS.length+'）'
  if(!this.entry.dataReady)return '正在读取药园存档…'
  return '正在准备游戏画面…'
 },
 guidePlotIndex(){const empty=this.state.plots.findIndex((p,i)=>!p.crop && this.plotUnlocked(i,this.state.level));return empty>=0?empty:Math.max(0,this.state.plots.findIndex(p=>p.crop))},
 guideStep(){const step=GUIDE_STEPS[this.guideIndex];return this.guideIndex===0 && this.state.plots[this.guidePlotIndex]?.crop?{...step,title:'认识药田里的药材',text:'这里已经种有药材。苗旁显示成长进度，成熟后点击药材或“一键收获”，收进自己的背包。'}:step},
 guideLayout(){return spotlightLayout(this.guideRect,{width:this.windowWidth,height:this.windowHeight,top:this.safeTop+8,bottom:this.safeBottom+8})},
 guideCount(){return GUIDE_STEPS.length}
}
export const entryMethods = {
 async watchEntryNetwork(api){
  this.stopEntryNetwork();this.entry.networkChecking=true
  const observer=observeGardenNetwork(api,connected=>this.entryConnectivity(connected,!this.entry.networkChecking))
  entryNetworks.set(this,observer)
  try{await observer.ready}finally{if(entryNetworks.get(this)===observer)this.entry.networkChecking=false}
 },
 stopEntryNetwork(){entryNetworks.get(this)?.dispose();entryNetworks.delete(this);this.entry.networkChecking=false},
 startEntryArtwork(){this.cancelEntryArtwork();const request=createArtworkRequest();entryArtworkRequests.set(this,request);return request},
 cancelEntryArtwork(){entryArtworkRequests.get(this)?.cancel();entryArtworkRequests.delete(this)},
 entryConnectivity(connected,resume=true){
  const wasOffline=this.entry.offline;this.entry.offline=!connected
  if(!connected){
   if(this.entryReady || wasOffline && this.entry.networkPaused)return
   this.entry.networkPaused=true;this.entry.assetToken++;this.cancelEntryArtwork();this.artworkLoading=false;this.entry.retrying=false;this.entry.timedOut=false
   this.clearEntryTimeout();this.clearEntryRecovery();this.coverEntryScene();return
  }
  if(wasOffline && this.entry.networkPaused && resume && this.visible && this.user?.id)this.restartConnectedEntry()
 },
 resetEntryNetworkPass(){
  this.cancelEntryArtwork();this.entry.networkPaused=false;this.entry.images={};this.entry.decoded={};this.entry.failed=[];this.entry.timedOut=false;this.entry.retrying=false;this.entry.recoveryAttempts=0
 },
 restartConnectedEntry(){
  if(this.entry.offline || !this.visible || !this.user?.id)return
  const dataMissing=!this.entry.dataReady || !!this.entry.dataError
  this.resetEntryNetworkPass();this.gardenStarted=true;this.loadArtwork(true)
  if(dataMissing && !this.pendingCommand)this.loadGame()
 },
 coverEntryScene(){this.dismissGuide();this.entry.renderToken++;this.entry.revealed=false;this.entry.sceneMounted=false;this.entry.sceneLoaded='';this.entry.renderPending=false},
 beginEntryData(){this.coverEntryScene();this.entry.dataReady=false;this.entry.dataError='';this.guideSeenServer=false;this.guideServerReady=false;this.guidePresented=false;this.guideSyncToken++;this.guideSyncOwner=null},
 finishEntryData(){this.entry.dataReady=true;this.entry.dataError='';this.tryRevealEntry()},
 acceptGuideStatus(status){if(status?.version===1 && typeof status.seen==='boolean'){this.guideServerReady=true;this.guideSeenServer=status.seen}},
 acceptEntryArtwork(event,token){
  if(token!==this.entry.assetToken || !ENTRY_ARTWORK_KEYS.includes(event.key))return
  const key=event.key,previous=this.entry.images[key]
  if(event.status==='retrying')this.entry.retrying=true
  if(event.status==='failed'){this.failEntryImage(key,this.artwork[key],token);return}
  const progress=Number.isFinite(event.progress)?Math.max(0,Math.min(1,event.progress)):0
  this.entry.images[key]={progress:Math.max(previous?.progress || 0,progress),ready:event.status==='ready' || !!previous?.ready}
  if(event.status==='ready' && event.src){
   if(this.artwork[key]!==event.src)delete this.entry.decoded[key]
   this.artwork[key]=event.src;this.entry.failed=this.entry.failed.filter(k=>k!==key);this.assetIssue=!!this.entry.failed.length
  }
 },
 decodedEntryImage(key,src,token){
  if(token!==this.entry.assetToken || this.artwork[key]!==src || !this.entry.images[key]?.ready)return
  this.entry.decoded[key]=src;this.tryRevealEntry()
 },
 failEntryImage(key,src,token){
  if(token!==this.entry.assetToken || !ENTRY_ARTWORK_KEYS.includes(key) || src && this.artwork[key]!==src)return
  if(!this.entry.failed.includes(key))this.entry.failed.push(key)
  delete this.entry.decoded[key];this.assetIssue=true;this.coverEntryScene()
 },
 clearEntryTimeout(){if(this.entryTimer)clearTimeout(this.entryTimer);this.entryTimer=null},
 watchEntryTimeout(){
  this.clearEntryTimeout();const token=this.entry.assetToken
  this.entryTimer=setTimeout(()=>{this.entryTimer=null;if(token===this.entry.assetToken && !this.entryReady && this.visible){if(this.artworkLoading)this.watchEntryTimeout();else this.entry.timedOut=true}},65000)
 },
 tryRevealEntry(){
  if(this.entryReady || this.entry.offline || !this.visible || !this.entry.dataReady || this.entry.dataError || this.artworkLoading || this.entry.failed.length)return
  if(!ENTRY_ARTWORK_KEYS.every(k=>this.entry.images[k]?.ready && this.artwork[k] && this.entry.decoded[k]===this.artwork[k]))return
  if(!this.entry.sceneMounted){this.centerScene();this.entry.sceneMounted=true}
  if(this.entry.sceneLoaded!==this.sceneImage || this.entry.renderPending)return
  const epoch=this.epoch,token=this.entry.renderToken;this.entry.renderPending=true
  this.$nextTick(()=>{
   if(!this.visible || epoch!==this.epoch || token!==this.entry.renderToken || this.entry.failed.length)return
   this.commitEntryFrame(rendered=>{
    if(!this.visible || epoch!==this.epoch || token!==this.entry.renderToken || this.entry.failed.length)return
    this.entry.renderPending=false
    if(!rendered){this.entry.timedOut=true;return}
    this.entry.timedOut=false;this.entry.revealed=true;this.clearEntryTimeout();this.showFirstGuide()
   })
  })
 },
 decodedEntryScene(src,token){if(token!==this.entry.renderToken || !this.entry.sceneMounted || src!==this.sceneImage)return;this.entry.sceneLoaded=src;this.tryRevealEntry()},
 failedEntryScene(src,token){if(token===this.entry.renderToken && this.entry.sceneMounted && src===this.sceneImage)this.artworkError(this.artwork.world?'world':'scene')},
 clearEntryRecovery(){if(this.entryRecoveryTimer)clearTimeout(this.entryRecoveryTimer);this.entryRecoveryTimer=null;this.entry.recoveryRequested=false},
 queueEntryRecovery(){
  this.entry.recoveryRequested=true
  if(!this.visible || this.entry.offline || this.artworkLoading || this.entryRecoveryTimer || this.entry.recoveryAttempts>=2)return
  const token=this.entry.assetToken,epoch=this.epoch
  this.entryRecoveryTimer=setTimeout(()=>{
   this.entryRecoveryTimer=null
   if(!this.visible || token!==this.entry.assetToken || epoch!==this.epoch)return
   this.entry.recoveryAttempts++;this.loadArtwork(true)
  },1000)
 },
 retryEntry(){if(this.entry.offline || this.artworkLoading || this.sessionRestoring)return;this.clearEntryRecovery();this.entry.recoveryAttempts=0;const dataMissing=!this.entry.dataReady || !!this.entry.dataError;this.entry.timedOut=false;this.entry.dataError='';this.loadArtwork(true);if(dataMissing)this.loadGame()},
 enterLocalGarden(){if(!this.entry.dataError)return;this.mode='local';this.connectionNotice='本机药园与云端分开保存，联网后可重新连接。';this.finishEntryData();if(this.syncLocalGardenKnowledge)this.syncLocalGardenKnowledge()},
 showFirstGuide(){
  if(!this.entryReady || !this.visible || this.visiting || !this.user?.id || this.mode!=='online' || !this.guideServerReady || this.guideSeenServer || this.guidePresented)return
  if(this.openGuide()){this.guidePresented=true;this.syncGuideSeen()}
 },
 async syncGuideSeen(){
  const owner=this.user?.id
  if(!owner || this.mode!=='online' || !this.guideServerReady || !this.guidePresented || this.guideSeenServer || this.guideSyncOwner===owner)return
  const epoch=this.epoch,token=++this.guideSyncToken;this.guideSyncOwner=owner
  try{const result=await this.onboardingRequest('/herb-garden/onboarding',{method:'POST',data:{}});if(token===this.guideSyncToken && epoch===this.epoch && this.user?.id===owner)this.acceptGuideStatus(result.onboarding)}catch{/* Re-read server status on the next entry; never persist a competing phone flag. */}
  finally{if(token===this.guideSyncToken)this.guideSyncOwner=null}
 },
 openGuide(){
  if(!this.entryReady || !this.visible || this.visiting || this.busy || this.pendingCommand)return false
  if(this.guideOpen)return true
  this.guideSavedCamera={x:this.sceneX,y:this.sceneY,hidden:this.hiddenGardenUI};this.guideIndex=0;this.guideOpen=true
  this.hiddenGardenUI=false;this.panel='';this.closeSeedPicker();this.positionGuideStep();return true
 },
 positionGuideStep(){
  if(!this.guideOpen || !this.visible)return
  const token=++this.guideToken,epoch=this.epoch,step=this.guideStep;this.guideRect=null;this.guidePending=true;this.guideError=''
  this.hiddenGardenUI=step.id==='pharmacy' || step.id==='orders'
  if(step.id==='plant'){
   const tile=this.fieldTiles[this.guidePlotIndex];this.moveScene({detail:{x:this.worldWidth/2-tile.x,y:this.windowHeight*.44-(tile.y-28)}})
  }else if(step.id==='pharmacy' || step.id==='orders'){
   const building=this.activeBuildings.find(b=>b.id===(step.id==='orders'?'clinic':'pharmacy'))
   if(building){const map=this.mapSize;this.moveScene({detail:{x:this.worldWidth/2-(building.x+building.width/2)*map.width,y:this.overlayTop+28-building.y*map.height}})}
  }
  const current=()=>this.guideOpen && this.visible && epoch===this.epoch && token===this.guideToken
  const measure=attempt=>{
   if(!current())return
   this.measureGuideTarget(step.target,rect=>{
    if(!current())return
    if(validGuideRect(rect) && rect.left+rect.width>0 && rect.top+rect.height>0 && rect.left<this.windowWidth && rect.top<this.windowHeight){this.guideRect={left:rect.left,top:rect.top,width:rect.width,height:rect.height};this.guidePending=false;return}
    if(attempt===0){this.$nextTick(()=>measure(1));return}
    this.guidePending=false;this.guideError='暂时未找到操作位置，请重试或跳过指引。'
   })
  }
  this.$nextTick(()=>measure(0))
 },
 nextGuide(){if(!this.guideOpen || this.guidePending || this.guideError)return;if(this.guideIndex<this.guideCount-1){this.guideIndex++;this.positionGuideStep()}else this.dismissGuide()},
 previousGuide(){if(this.guideIndex>0 && !this.guidePending){this.guideIndex--;this.positionGuideStep()}},
 dismissGuide(){const saved=this.guideSavedCamera;this.guideToken++;this.guideOpen=false;this.guideIndex=0;this.guideRect=null;this.guidePending=false;this.guideError='';this.guideSavedCamera=null;if(saved){this.restoreHomeScene(saved);this.hiddenGardenUI=saved.hidden}},
 pauseEntry(){this.stopEntryNetwork();if(this.artworkLoading){this.entry.assetToken++;this.artworkLoading=false;this.entry.networkPaused=true}this.cancelEntryArtwork();this.coverEntryScene();this.clearEntryTimeout();this.clearEntryRecovery();this.guideSyncToken++;this.guideSyncOwner=null},
 disposeEntry(){this.pauseEntry();this.entry.assetToken++}
}
