// Resource values are game prices, unrelated to clinical efficacy or real cost.
export function auditRecipeValues(recipes, rawItems, crops, fee=2) {
 const lookup=id=>recipes.find(x=>x.id===id) || rawItems.find(x=>x.id===id) || crops.find(x=>x.id===id)
 const resolved=new Set(), visiting=new Set()
 const cost=recipe=>Object.entries(recipe.ingredients).reduce((sum,[id,count])=>{
  const input=lookup(id)
  if(!input)throw new Error('Missing game resource '+id)
  if(input.ingredients)prepare(input)
  return sum+input.price*count
 },0)
 function prepare(recipe){
  if(resolved.has(recipe.id))return
  if(visiting.has(recipe.id))throw new Error('Cyclic processing recipe '+recipe.id)
  visiting.add(recipe.id)
  const inputValue=cost(recipe)
  if(recipe.stage==='prepared')recipe.price=Math.max(recipe.price,inputValue+fee+2)
  recipe.pricing={revision:1,inputValue,fee,margin:recipe.price-inputValue-fee}
  visiting.delete(recipe.id);resolved.add(recipe.id)
 }
 recipes.filter(r=>r.stage==='prepared').forEach(prepare)
 let previousMax=0
 const levels=[...new Set(recipes.filter(r=>r.stage==='medicine').map(r=>r.unlock))].sort((a,b)=>a-b)
 for(const level of levels){
  const group=recipes.filter(r=>r.stage==='medicine' && r.unlock===level)
  for(const recipe of group){
   const inputValue=cost(recipe)
   // Cost floor plus a visible progression return; an earlier level's most
   // valuable medicine sets a floor for every medicine at the next level.
   recipe.price=Math.ceil(Math.max(recipe.price,inputValue+fee+Math.max(24,level*5),previousMax+20)/10)*10
   recipe.pricing={revision:1,inputValue,fee,margin:recipe.price-inputValue-fee}
  }
  previousMax=Math.max(...group.map(r=>r.price))
 }
 return recipes
}

// Compare prices within a resource category. A seedling is not priced against
// a finished formula. Retain existing values unless progression/cost needs more.
export function auditEconomy(recipes, rawItems, crops, fee=2) {
 const levels=items=>[...new Set(items.map(item=>item.unlock))].sort((a,b)=>a-b)
 function raiseBands(items, field, rank) {
  let previousMax=0
  for(const level of levels(items)) {
   const group=items.filter(item=>item.unlock===level)
   const ranks=rank?[...new Set(group.map(rank))].sort((a,b)=>a-b):[0]
   for(const value of ranks) {
    const bucket=rank?group.filter(item=>rank(item)===value):group
    for(const item of bucket)item[field]=Math.max(item[field],previousMax+1)
    previousMax=Math.max(...bucket.map(item=>item[field]))
   }
  }
 }
 raiseBands(crops.filter(item=>item.acquisition!=='source'),'seedPrice')
 const cultivable=crops.filter(item=>item.acquisition!=='source')
 const cropByHerb=new Map(cultivable.map(item=>[item.id,item]))
 raiseBands(rawItems.filter(item=>item.stage==='raw'),'price',item=>cropByHerb.get(item.herbId).seedPrice)
 raiseBands(rawItems.filter(item=>item.stage==='other'),'price')
 const lookup=new Map([...crops,...rawItems,...recipes].map(item=>[item.id,item]))
 const prepared=recipes.filter(item=>item.stage==='prepared'),resolved=new Set(),visiting=new Set()
 // Compare like-for-like primary preparations: one harvested herb -> one
 // prepared unit at that crop's level. Further processing has its own costs.
 const primary=prepared.flatMap(item=>{
  const entries=Object.entries(item.ingredients)
  if(entries.length!==1 || entries[0][1]!==1)return []
  const input=lookup.get(entries[0][0]),crop=cropByHerb.get(input?.herbId)
  return input?.stage==='raw' && crop?.unlock===item.unlock?[{item,crop}]:[]
 })
 let previousMax=0
 for(const level of levels(prepared)) {
  const group=prepared.filter(item=>item.unlock===level)
  function prepare(item) {
   if(resolved.has(item.id))return
   if(visiting.has(item.id))throw new Error('Cyclic processing recipe '+item.id)
   visiting.add(item.id)
   const chain=primary.find(row=>row.item.id===item.id)
   let chainFloor=0
   if(chain)for(const earlier of primary.filter(row=>row.item.unlock===item.unlock && row.crop.seedPrice<chain.crop.seedPrice)) {
    prepare(earlier.item);chainFloor=Math.max(chainFloor,earlier.item.price+1)
   }
   const inputValue=Object.entries(item.ingredients).reduce((sum,[id,count])=>{
    const input=lookup.get(id)
    if(!input)throw new Error('Missing game resource '+id)
    if(input.stage==='prepared') {
     if(input.unlock>item.unlock)throw new Error('Prepared input unlocks after output: '+id+' -> '+item.id)
     prepare(input)
    }
    return sum+input.price*count
   },0)
   item.price=Math.max(item.price,previousMax+1,chainFloor,inputValue+fee+2)
   visiting.delete(item.id);resolved.add(item.id)
  }
  group.forEach(prepare)
  previousMax=Math.max(...group.map(item=>item.price))
 }
 // Formula prices also cover the newly audited inputs and keep level bands.
 auditRecipeValues(recipes,rawItems,crops,fee)
 for(const item of recipes)item.pricing.revision=2
 // The old buy(jineijin) endpoint must charge the same as buy_supply(jineijin).
 for(const crop of crops.filter(item=>item.acquisition==='source')) {
  const item=lookup.get(crop.id)
  if(item){crop.seedPrice=item.price;crop.price=item.price}
 }
 return {revision:2,policy:'crop-chain-ranks-and-level-bands-v2',prices:[
  ...crops.filter(item=>item.acquisition!=='source').map(item=>({id:item.id,level:item.unlock,buy:item.seedPrice})),
  ...rawItems.map(item=>({id:item.id,level:item.unlock,sell:item.price,...(item.stage==='other'?{buy:item.price}:{})})),
  ...recipes.map(item=>({id:item.id,level:item.unlock,sell:item.price}))
 ]}
}
