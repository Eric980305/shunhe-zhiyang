import { LIFE_RULES } from './garden-life-rules.js'
import { recordFromPairs } from './runtime-compat.js'
export { LIFE_RULES } from './garden-life-rules.js'
export const LIFE_ACTIONS = ['buy_decoration', 'place_decoration', 'recall_decoration', 'recall_decorations', 'claim_flowers', 'exchange_ingots', 'exchange_coins']
export const decorationFor = id => LIFE_RULES.items.find(item => item.id === id)
const clone = value => JSON.parse(JSON.stringify(value))
export function ensureGardenLife(state) {
 if (!state.decorations) state.decorations = { ...clone(LIFE_RULES.starter), version: 1, nextId: 2, revision: 0 }
 if (!state.peach) state.peach = { received: 0, claimed: [] }
 if (state.ingots == null) state.ingots = 0
 return state.decorations
}
export function lifePoint(x, y) {
 const g = LIFE_RULES.grid
 return { x: g.originX + (x - y) / g.scaleX, y: g.originY + (x + y) / g.scaleY }
}
export function lifeCell(px, py) {
 const g = LIFE_RULES.grid, dx = (px - g.originX) * g.scaleX, dy = (py - g.originY) * g.scaleY
 return { x: Math.round((dx + dy) / 2), y: Math.round((dy - dx) / 2) }
}
export function decorationCells(item, x, y, rotation) {
 const width = rotation % 2 ? item.depth : item.width, depth = rotation % 2 ? item.width : item.depth, result = []
 for (let i = 0; i < width; i++) for (let j = 0; j < depth; j++) result.push({ x: x + i, y: y + j })
 return result
}
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const onSegment = (a,b,p) => Math.abs(cross(a,b,p))<1e-7 && p[0]>=Math.min(a[0],b[0])-1e-7 && p[0]<=Math.max(a[0],b[0])+1e-7 && p[1]>=Math.min(a[1],b[1])-1e-7 && p[1]<=Math.max(a[1],b[1])+1e-7
function intersects(a,b,c,d) { return cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0 || onSegment(a,b,c) || onSegment(a,b,d) || onSegment(c,d,a) || onSegment(c,d,b) }
export function pointInPolygon(p,polygon) {
 let inside=false
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) { const a=polygon[i],b=polygon[j];if(onSegment(a,b,p))return true;if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside }
 return inside
}
function edgesIntersect(a,b) { return a.some((p,i)=>b.some((q,j)=>intersects(p,a[(i+1)%a.length],q,b[(j+1)%b.length]))) }
function overlaps(a,b) { return edgesIntersect(a,b) || a.some(p=>pointInPolygon(p,b)) || b.some(p=>pointInPolygon(p,a)) }
const terrainCells=new Map()
export function freeLifeCell(x, y) {
 const g=LIFE_RULES.grid
 if (!Number.isInteger(x) || !Number.isInteger(y) || x<g.min || y<g.min || x>=g.size || y>=g.size)return false
 const key=x+':'+y;if(terrainCells.has(key))return terrainCells.get(key)
 const t=LIFE_RULES.terrain,p=lifePoint(x,y),px=p.x*t.width,py=p.y*t.height,dx=t.width/g.scaleX,dy=t.height/g.scaleY
 const diamond=[[px-dx,py],[px,py-dy],[px+dx,py],[px,py+dy]]
 const allowed=t.buildable.some(poly=>diamond.every(v=>pointInPolygon(v,poly)) && !edgesIntersect(diamond,poly)) && ![...t.obstacles.map(o=>o.polygon),...t.fields].some(poly=>overlaps(diamond,poly))
 terrainCells.set(key,allowed);return allowed
}
export function placementValid(layout, item, x, y, rotation, instance = '') {
 if (!item || ![x,y,rotation].every(Number.isInteger) || rotation < 0 || rotation > 3) return false
 const cells = decorationCells(item, x, y, rotation)
 if (!cells.every(p => freeLifeCell(p.x, p.y))) return false
 const occupied = new Set(layout.placed.filter(p => p.id !== instance).flatMap(p => decorationCells(decorationFor(p.item),p.x,p.y,p.rotation).map(c => c.x + ':' + c.y)))
 return cells.every(p => !occupied.has(p.x + ':' + p.y))
}
export function firstDecorationSpace(layout, item, rotation = 0) {
 for (let y = LIFE_RULES.grid.min; y < LIFE_RULES.grid.size; y++) for (let x = LIFE_RULES.grid.min; x < LIFE_RULES.grid.size; x++) if (placementValid(layout,item,x,y,rotation)) return { x,y }
 return null
}
export function applyGardenLife(state, action) {
 const layout = ensureGardenLife(state), kind = action.type
 const require = (value,message) => { if (!value) throw Error(message) }
 const add = (bag,key,n) => { bag[key] = (bag[key] || 0) + n }
 require((action.count ?? 1) === 1 || ['buy_decoration','exchange_ingots','exchange_coins'].includes(kind), '本次请选择一件装饰。')
 if(kind==='exchange_ingots' || kind==='exchange_coins') {
  const reverse=kind==='exchange_coins',quote=reverse?coinExchangeQuote(state.ingots,action.count ?? 1,state.coins):ingotExchangeQuote(state.coins,action.count ?? 1)
  require(action.currency===(reverse?'coins':'ingots'),'请更新客户端后选择兑换方向。');require(quote.valid,quote.error)
  if(reverse){state.ingots-=quote.count;state.coins+=quote.coins;return '已用'+quote.count+'元宝兑换'+quote.coins+'铜钱'}
  require(Number.isSafeInteger(state.ingots+quote.count),'元宝数量已达上限。')
  state.coins-=quote.coins;state.ingots+=quote.count
  return '已用'+quote.coins+'铜钱兑换'+quote.count+'元宝'
 }
 if (kind === 'claim_flowers') {
  const reward = LIFE_RULES.rewards.find(r => r.flowers === action.threshold)
  require(reward, '奖励档位不存在。')
  require(state.peach.received >= reward.flowers, '收到的桃花尚未达到这一档。')
  require(!state.peach.claimed.includes(reward.flowers), '这一档奖励已经领取。')
  state.coins += reward.coins
  Object.entries(reward.tools).forEach(([id,n]) => add(state.tools,id,n))
  Object.entries(reward.decorations).forEach(([id,n]) => add(layout.bag,id,n))
  state.peach.claimed.push(reward.flowers); layout.revision++
  return '已领取' + reward.flowers + '朵桃花奖励，装饰已放入编辑包'
 }
 require(Number.isInteger(action.layoutRevision) && action.layoutRevision === layout.revision, '布置已变化，请刷新后重新选择。')
 const item = decorationFor(action.item)
 if (kind === 'buy_decoration') {
  require(action.currency==='ingots','装饰已改用元宝购买，请更新客户端。')
  require(item && item.price != null, '这件装饰通过桃花奖励获得。')
  const n = action.count ?? 1, placed = layout.placed.filter(p => p.item === item.id).length
  require(Number.isInteger(n) && n > 0 && n <= 30, '请选择1至30件。')
  require(placed < item.limit, '这件装饰已到放置上限。')
  require((layout.bag[item.id] || 0) + placed + n <= 99, '编辑包中这件装饰已足够。')
  require(state.ingots >= n * item.price, '元宝不足，可用20铜钱兑换1元宝，或完成药堂订单。')
  state.ingots -= n * item.price; add(layout.bag,item.id,n)
 } else if (kind === 'place_decoration') {
  require(item, '装饰不存在。')
  const placed = layout.placed.find(p => p.id === action.instance)
  require(!action.instance || placed && placed.item === item.id, '这件装饰已变化，请重新选择。')
  require(placed || layout.bag[item.id] > 0, '编辑包里没有这件装饰。')
  require(placed || layout.placed.length < LIFE_RULES.grid.maxPlaced, '药园装饰已达总上限。')
  require(placed || layout.placed.filter(p => p.item === item.id).length < item.limit, '这件装饰已到放置上限。')
  require(placementValid(layout,item,action.x,action.y,action.rotation,action.instance), '此处不能放置，请避开药田、建筑和其他装饰。')
  if (placed) Object.assign(placed,{ x:action.x, y:action.y, rotation:action.rotation })
  else { add(layout.bag,item.id,-1); layout.placed.push({ id:'decor-' + layout.nextId++, item:item.id, x:action.x, y:action.y, rotation:action.rotation }) }
 } else if (['recall_decoration','recall_decorations'].includes(kind)) {
  const recalled = layout.placed.filter(p => kind === 'recall_decorations' || p.id === action.instance)
  require(recalled.length, '没有可收回的装饰。')
  recalled.forEach(p => add(layout.bag,p.item,1)); layout.placed = layout.placed.filter(p => !recalled.includes(p))
 } else throw Error('装饰操作不存在。')
 layout.revision++
 return kind === 'buy_decoration' ? '已购入' + (action.count || 1) + '件' + item.name : kind === 'place_decoration' ? '已放置' + item.name : '装饰已收回编辑包'
}
export function ingotExchangeQuote(coins,quantity) {
 const count=typeof quantity==='string' && /^\d+$/.test(quantity) ? Number(quantity) : quantity
 const maximum=Math.floor(coins/LIFE_RULES.currency.exchangeCoins)
 if(!Number.isSafeInteger(count) || count<1)return {valid:false,count:0,coins:0,maximum,error:'请输入大于0的整数。'}
 if(count>maximum)return {valid:false,count,coins:0,maximum,error:'铜钱不足，20铜钱可兑换1元宝。'}
 return {valid:true,count,coins:count*LIFE_RULES.currency.exchangeCoins,maximum,error:''}
}
export function coinExchangeQuote(ingots,quantity,coins=0) {
 const count=typeof quantity==='string' && /^\d+$/.test(quantity) ? Number(quantity) : quantity
 const capacity=Math.floor((Number.MAX_SAFE_INTEGER-coins)/LIFE_RULES.currency.exchangeCoins),maximum=Math.min(ingots,capacity)
 if(!Number.isSafeInteger(count) || count<1)return {valid:false,count:0,coins:0,maximum,error:'请输入大于0的整数。'}
 if(count>ingots)return {valid:false,count,coins:0,maximum,error:'元宝不足，1元宝可兑换20铜钱。'}
 if(count>capacity)return {valid:false,count,coins:0,maximum,error:'铜钱数量已达上限。'}
 return {valid:true,count,coins:count*LIFE_RULES.currency.exchangeCoins,maximum,error:''}
}
export const orderIngotReward = offer => { const rewards=LIFE_RULES.currency.orderRewards.filter(r=>offer.xp>=r.minimumXP);return rewards[rewards.length-1].ingots }
export const currencyText = amount => amount>=1e8 ? (Math.floor(amount/1e7)/10)+'亿' : amount>=1e4 ? (Math.floor(amount/1e3)/10)+'万' : String(amount || 0)
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? recordFromPairs(Object.keys(value).sort().map(key => [key,canonical(value[key])])) : value
export const matchesLifeRules = rules => JSON.stringify(canonical(rules)) === JSON.stringify(canonical(LIFE_RULES))
export const timeSinceVisit = (at, now) => {
 const minutes = Math.max(0,Math.floor((now-at)/60000))
 return minutes < 1 ? '刚刚来过' : minutes < 60 ? minutes + '分钟前来过' : minutes < 1440 ? Math.floor(minutes/60) + '小时前来过' : Math.floor(minutes/1440) + '天前来过'
}
