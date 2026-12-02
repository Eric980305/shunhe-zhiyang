// Presentation only: stable orders and the existing action service own all resources.
export const CLINIC_TIMING = Object.freeze({ enter:1800, approach:1200, handoff:800, leave:1500, return:1000 })
export const CLINIC_POINTS = Object.freeze({ door:{x:12,y:91}, aisle:{x:27,y:73}, desk:{x:52,y:74}, seats:[{x:29,y:54},{x:46,y:46},{x:62,y:40}] })
const point = p => ({x:p.x,y:p.y})
const mix = (a,b,t) => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
const bounded = t => Math.max(0,Math.min(1,t))
export function clinicProfile(order) {
 const id=order.visitor,patient=!['gatherer','pharmacist','master','apprentice'].includes(id)
 const status=patient?(order.rarity==='epic'?'仕宦来客':order.rarity==='rare'?'富户来客':'街坊百姓'):id==='apprentice'?'药徒':id==='gatherer'?'采药人':'药师'
 let sprite=({gatherer:2,elder:0,pharmacist:7,master:3,apprentice:4,cough:1,sweat:6,thirst:8,fatigue:7})[id] ?? 5
 if(patient && order.rarity==='epic' && !/姑娘|娘|小满/.test(order.name || ''))sprite=8
 if(patient && order.rarity==='rare' && !/姑娘|娘|小满/.test(order.name || ''))sprite=6
 const count=Array.isArray(order.needs)?order.needs.reduce((n,row)=>n+row.needed,0):Object.values(order.needs || {}).reduce((n,v)=>n+v,0)
 const kinds=Array.isArray(order.needs)?order.needs.length:Object.keys(order.needs || {}).length,demand=count+kinds*2
 const mood=demand>=8?{emoji:'🥺',label:'十分殷切'}:demand>=4?{emoji:'😟',label:'盼望备齐'}:{emoji:'🙂',label:'从容候诊'}
 return {sprite,status,patient,mood}
}
export function clinicActor(order,slot,now) {
 return {id:order.id,slot,order,stage:'entering',phaseAt:now+slot*280,from:point(CLINIC_POINTS.door)}
}
export function clinicPoint(actor,now) {
 const seat=CLINIC_POINTS.seats[actor.slot] || CLINIC_POINTS.seats[0]
 if(actor.stage==='entering') {
  const t=bounded((now-actor.phaseAt)/CLINIC_TIMING.enter)
  return t<.4?mix(CLINIC_POINTS.door,CLINIC_POINTS.aisle,t/.4):mix(CLINIC_POINTS.aisle,seat,(t-.4)/.6)
 }
 if(actor.stage==='approaching')return mix(actor.from || seat,CLINIC_POINTS.desk,bounded((now-actor.phaseAt)/CLINIC_TIMING.approach))
 if(['submitting','confirmation','handoff'].includes(actor.stage))return point(CLINIC_POINTS.desk)
 if(actor.stage==='returning')return mix(actor.from || CLINIC_POINTS.desk,seat,bounded((now-actor.phaseAt)/CLINIC_TIMING.return))
 if(actor.stage==='leaving') {
  const t=bounded((now-actor.phaseAt)/CLINIC_TIMING.leave),from=actor.from || CLINIC_POINTS.desk
  return t<.45?mix(from,CLINIC_POINTS.aisle,t/.45):mix(CLINIC_POINTS.aisle,CLINIC_POINTS.door,(t-.45)/.55)
 }
 return point(seat)
}
export const clinicWalking = actor => ['entering','approaching','returning','leaving'].includes(actor.stage)

// Quotes retain their stable IDs. Distinct visual guests prevent repeated
// supply templates from creating identical people in the same room.
const guests = [
 [0,'林伯','Uncle Lin'],[1,'小满','Xiao Man'],[2,'阿青','A-Qing'],
 [3,'顾师傅','Master Gu'],[4,'小禾','Xiao He'],[5,'阿川','A-Chuan'],
 [6,'周先生','Mr. Zhou'],[7,'沈娘','Shen'],[8,'许先生','Mr. Xu']
]
const names = guests.reduce((all,[,name,en])=>({...all,[name]:en}),{'柳姑娘':'Miss Liu'})
function guestFor(order,occupied) {
 const original=String(order.name || '').split('·').pop().trim(),profile=clinicProfile(order)
 const preferred=names[original]?[profile.sprite,original,names[original]]:guests[7]
 const alternatives=order.visitor==='apprentice'?[[4,'小禾','Xiao He'],[1,'小竹','Xiao Zhu'],[5,'小川','Xiao Chuan']]
  :order.visitor==='gatherer'?[[2,'阿青','A-Qing'],[5,'阿川','A-Chuan'],[6,'阿远','A-Yuan']]
  :['pharmacist','master'].includes(order.visitor)?[guests[7],guests[3],[6,'程师傅','Master Cheng']]
  :/姑娘|娘|小满/.test(original)?[guests[1],guests[7],[0,'陶婆婆','Granny Tao']]
  :[guests[6],guests[8],guests[3],guests[2],guests[5]]
 const [sprite,name,englishName]=[preferred,...alternatives,...guests].find(([sprite,name])=>!occupied.some(guest=>guest.sprite===sprite || guest.name===name))
 return {sprite,name,englishName,sourceName:names[original]?original:'',englishSourceName:names[original] || ''}
}

export function clinicRoomGeometry(width,height) {
 return {width:Math.round(width*1.22),height:Math.round(Math.max(height*1.18,width*1.22*4/3))}
}
export function clampClinicCamera(x,y,width,height,room) {
 return {x:Math.max(width-room.width,Math.min(0,x)),y:Math.max(height-room.height,Math.min(0,y))}
}
// Native movable-view sends a click after some drags. Keep gesture state separate
// from the order controller, so moving the camera never selects or serves anyone.
export function createClinicDragGuard(clock=Date.now) {
 let origin=null,moved=false,until=0
 const cancel=()=>{origin=null;moved=false;until=clock()+350}
 const position=touch=>{
  const x=touch?.clientX??touch?.pageX??touch?.x,y=touch?.clientY??touch?.pageY??touch?.y
  return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null
 }
 const measure=touch=>{const p=position(touch);if(origin&&p&&Math.hypot(p.x-origin.x,p.y-origin.y)>5)moved=true}
 return {
  start(touches){if(touches?.length!==1||!position(touches[0])){cancel();return}origin=position(touches[0]);moved=false;until=0},
  move(touches){if(touches?.length!==1){cancel();return}measure(touches[0])},
  end(touches){if(touches?.length===1)measure(touches[0]);if(moved)until=clock()+350;origin=null;moved=false},
  cameraMoved(source){if(['touch','touch-out-of-bounds','friction'].includes(source)){if(origin)moved=true;until=clock()+350}},
  cancel,
  blocked(){return moved||clock()<until}
 }
}
export function reconcileClinicActors(actors,orders,now,held='') {
 const ids=new Set(orders.map(order=>order.id)),next=[]
 for(const original of actors) {
  const actor={...original},current=orders.find(order=>order.id===actor.id)
  if(current)actor.order=current
  if(actor.id!==held && !ids.has(actor.id) && actor.stage!=='leaving')Object.assign(actor,{stage:'leaving',from:clinicPoint(actor,now),phaseAt:now})
  if(actor.stage==='leaving' && now>=actor.phaseAt+CLINIC_TIMING.leave && actor.id!==held)continue
  if(actor.stage==='entering' && now>=actor.phaseAt+CLINIC_TIMING.enter)actor.stage='waiting'
  next.push(actor)
 }
 // Names and visitor types are display labels, not appointment identities.
 // Keep every stable quote reachable; its seat stays reserved only while the
 // previous visitor is actually leaving, never by a matching name elsewhere.
 orders.slice(0,3).forEach((order,slot)=>{
  if(!next.some(actor=>actor.id===order.id || actor.slot===slot))next.push(clinicActor(order,slot,now))
 })
 const occupied=next.filter(actor=>actor.guest).map(actor=>actor.guest)
 for(const actor of next)if(!actor.guest){actor.guest=guestFor(actor.order,occupied);occupied.push(actor.guest)}
 return next
}

// The visual delay never commits, retries or awards anything on its own.
export function createClinicService({orderFor,blocked,submit,phase,settled,clock=Date.now,timing=CLINIC_TIMING,schedule=setTimeout,cancelTimer=clearTimeout}) {
 let alive=true,busy=false,serial=0
 const timers=new Map()
 const wait=ms=>new Promise(resolve=>{const id=schedule(()=>{timers.delete(id);resolve(alive)},ms);timers.set(id,resolve)})
 async function serve(id,retry=false) {
  if(!alive || busy || !retry && (blocked() || !orderFor(id)?.ready))return false
  const token=++serial;busy=true
  const current=()=>alive && token===serial
  try {
   if(!retry) {
    phase(id,'approaching',clock())
    if(!await wait(timing.approach) || !current())return false
    // Inventory, unlocks or the quote can change while the person walks.
    if(blocked() || !orderFor(id)?.ready) {phase(id,'returning',clock());if(await wait(timing.return)&&current())phase(id,'waiting',clock());return false}
   }
   phase(id,'submitting',clock())
   const result=await submit(id,retry)
   if(!current()) {if(result?.ok)settled(id,result);return !!result?.ok}
   if(!result?.ok) {
    if(result?.pending)phase(id,'confirmation',clock())
    else {phase(id,'returning',clock());if(await wait(timing.return)&&current())phase(id,'waiting',clock())}
    return false
   }
   phase(id,'handoff',clock(),result)
   if(!await wait(timing.handoff) || !current()) {settled(id,result);return true}
   phase(id,'leaving',clock())
   await wait(timing.leave)
   if(current())phase(id,'done',clock())
   settled(id,result)
   return true
  } finally {if(token===serial)busy=false}
 }
 return {serve,get busy(){return busy},cancel(){alive=false;serial++;busy=false;for(const [id,resolve] of timers){cancelTimer(id);resolve(false)}timers.clear()}}
}
