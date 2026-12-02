import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import path from 'node:path'
import {createRequire} from 'node:module'
import {gardenLanguage,gardenText,gardenAlias,hasGardenCopy} from '../../../mobile/pages/herb-garden/garden-i18n.js'
import chinese from '../../../mobile/pages/herb-garden/editions/zh-CN.js'
import english from '../../../mobile/pages/herb-garden/editions/en-US.js'
import * as catalog from '../../../mobile/pages/herb-garden/catalog.js'
import {ATLAS_ARTWORK,ATLAS_ENGLISH_ARTWORK} from '../../../mobile/pages/herb-garden/atlas-artwork.js'
import {LIFE_RULES} from '../../../mobile/pages/herb-garden/garden-life-rules.js'
import {ORDER_RULES} from '../../../mobile/pages/herb-garden/order-rules.js'
import {PHARMACY_RULES} from '../../../mobile/pages/herb-garden/pharmacy-rules.js'
import {garden} from './garden-fixture.mjs'
const game=new URL('../../../mobile/pages/herb-garden/',import.meta.url)
const cjk=/[\u3400-\u9fff]/,tokens=s=>[...s.matchAll(/\{(\d+)\}/g)].map(m=>m[1]).sort()

test('Two complete fixed editions have matching format arguments and English contains no Chinese copy',()=>{
 assert.deepEqual(Object.keys(english),Object.keys(chinese))
 assert.ok(Object.keys(english).length>1000)
 for(const [key,value]of Object.entries(english)){
  assert.equal(chinese[key],key);assert.ok(value.trim(),key);assert.equal(cjk.test(value),false,key)
  assert.deepEqual(tokens(value),tokens(key),key)
 }
})
test('English regional language flags select English; other host locales select Chinese',()=>{
 for(const language of ['en-US','en','en-GB','en_GB','EN-us'])assert.equal(gardenLanguage(language),'en-US')
 for(const language of ['zh-CN','zh-TW','ja','fr',undefined])assert.equal(gardenLanguage(language),'zh-CN')
})
test('Every herb, processing lesson, visitor story, reward, tool and material has reviewed fixed English copy',()=>{
 const strings=[]
 function visit(value){if(typeof value==='string'&&cjk.test(value))strings.push(value);else if(value&&typeof value==='object')Object.values(value).forEach(visit)}
 visit(catalog);visit(LIFE_RULES);visit(ORDER_RULES);visit(PHARMACY_RULES)
 for(const value of strings){
  assert.ok(hasGardenCopy(value),value)
  const text=gardenText(value,'en-US')
  assert.equal(cjk.test(text),false,value)
  assert.ok(!text.includes('This action is unavailable'),value)
  assert.equal(gardenText(value,'zh-CN'),value)
 }
 for(const crop of catalog.CROPS)assert.ok(gardenText(catalog.seedName(crop),'en-US').length>3)
})
test('Known composed messages keep quantities, named items and exchange directions in English',()=>{
 const messages={
  '已用20铜钱兑换1元宝':'Exchanged 20 Coins for 1 Ingot',
  '已用2元宝兑换40铜钱':'Exchanged 2 Ingots for 40 Coins',
  '清单已交付，获得60铜钱、1元宝、18历练':'Order delivered. Received 60 Coins, 1 Ingot and 18 XP',
  '加工区1开始制作3份薄荷饮片':'Station 1: started 3 units of Prepared Mint',
  '已购入2件金盏花圃':'Bought 2 × Marigold Bed',
  '已领取3朵桃花奖励，装饰已放入编辑包':'Claimed the 3-blossom gift. Decorations are in your editing inventory.',
  '偷到1份薄荷，消耗20体力':'Took 1 unit of Mint for 20 Energy',
  '已收回2件装饰至编辑包':'Stored 2 decorations in your editing inventory',
  '薄荷还需01:20':'Mint: 01:20 remaining',
  '1.2万':'12K'
 }
 for(const [source,expected]of Object.entries(messages))assert.equal(gardenText(source,'en-US'),expected,source)
})
test('User names remain verbatim, including names that match a herb, with only the server role prefix localized',()=>{
 assert.equal(gardenText('{0}的药园','en-US',['薄荷']),"薄荷's garden")
 assert.equal(gardenText('{0}的药园','en-US',['1 Coins']),"1 Coins's garden")
 assert.equal(gardenText('药友-1 Coins偷走1份薄荷','en-US'),'Gardener · 1 Coins took 1 unit of Mint')
 assert.equal(gardenAlias('药友-缘壹','en-US'),'Gardener · 缘壹')
 assert.equal(gardenAlias('药友-薄荷','en-US'),'Gardener · 薄荷')
 assert.equal(gardenAlias('药友-缘壹','zh-CN'),'药友-缘壹')
 assert.equal(gardenText('药友-薄荷偷走1份薄荷','en-US'),'Gardener · 薄荷 took 1 unit of Mint')
})
test('Existing host language controls the page and English search without mutating game state or storage',async()=>{
 const fixture=garden(undefined,{language:'en-US'}),s=fixture.state,before=JSON.stringify(s.state)
 assert.equal(s.g('本草药园'),'Herb Garden');assert.equal(s.isGardenEnglish,true)
 assert.equal(fixture.definition.provide.call(s).gardenEdition(),'en-US')
 s.search='MINT';assert.deepEqual(Array.from(s.atlasItems,item=>item.id),['raw_bohe'])
 s.atlasTab='medicines';s.search='Jade';assert.deepEqual(Array.from(s.atlasItems,item=>item.id),['yupingfeng'])
 let loads=0;s.loadArtwork=()=>{loads++};s.loadGame=async()=>{};s.watchEntryTimeout=()=>{}
 fixture.locale.current='zh-CN';await fixture.definition.onShow.call(s)
 assert.equal(loads,1);assert.equal(s.g('本草药园'),'本草药园');assert.equal(s.isGardenEnglish,false)
 fixture.locale.current='en-GB';await fixture.definition.onShow.call(s)
 assert.equal(loads,2);assert.equal(s.g('本草药园'),'Herb Garden')
 assert.equal(JSON.stringify(s.state),before);assert.equal(fixture.storage.size,0)
})
test('All template text and accessible labels bind to an edition, with no dynamic translation dependency',()=>{
 const require=createRequire(import.meta.url)
 const {baseParse}=require((process.env.WELLNESS_APP_COMPILER_DIR || new URL('../../../mobile/tools/app-compiler/',import.meta.url).pathname) + '/node_modules/@vue/compiler-dom')
 const babel=require((process.env.WELLNESS_APP_COMPILER_DIR || new URL('../../../mobile/tools/app-compiler/',import.meta.url).pathname) + '/node_modules/@babel/parser')
 function expression(code,file){
  let ast;try{ast=babel.parseExpression(code)}catch{return}
  function scan(n){
   if(n.type==='CallExpression'&&n.callee.type==='Identifier'&&n.callee.name==='t'){
    assert.equal(file,'GardenClinicInterior.vue','Inline bilingual copy is limited to the clinic scene')
    assert.equal(n.arguments.length,2,file+': bilingual copy requires both editions')
    assert.ok(n.arguments.every(arg=>arg.type==='StringLiteral'),file+': template copy must be fixed text')
    assert.equal(cjk.test(n.arguments[1].value),false,file+': English copy contains Chinese')
    return
   }
   if(n.type==='ConditionalExpression'&&n.test.type==='Identifier'&&['english','isGardenEnglish'].includes(n.test.name)){
    const strings=node=>node.type==='StringLiteral'?[node.value]:Object.values(node).flatMap(v=>Array.isArray(v)?v.filter(x=>x?.type).flatMap(strings):v?.type?strings(v):[])
    assert.ok(strings(n.consequent).every(v=>!cjk.test(v)),file+': English branch contains Chinese');return
   }
   if(n.type==='StringLiteral'&&cjk.test(n.value))assert.ok(n.value in english,file+': '+n.value)
   for(const k in n)if(k!=='loc'&&n[k]&&typeof n[k]==='object'){
    if(Array.isArray(n[k]))n[k].forEach(c=>c?.type&&scan(c));else if(n[k].type)scan(n[k])
   }
  }
  scan(ast)
 }
 function walk(node,file){
  if(node.type===2)assert.equal(cjk.test(node.content),false,file+': unbound template text')
  if(node.type===5)expression(node.content.content,file)
  for(const prop of node.props||[]){
   if(prop.type===6&&prop.value&&['label','aria-label','title','placeholder'].includes(prop.name))assert.equal(cjk.test(prop.value.content),false,file)
   if(prop.type===7&&prop.exp&&prop.name!=='on'&&prop.name!=='for')expression(prop.exp.content,file)
  }
  for(const child of node.children||[])walk(child,file)
 }
 for(const name of fs.readdirSync(game).filter(name=>name.endsWith('.vue'))){
  const source=fs.readFileSync(new URL(name,game),'utf8'),template=source.slice(source.indexOf('<template>')+10,source.lastIndexOf('</template>'))
  if(name==='GardenClinicInterior.vue')assert.match(source,/t\(zh,en\)\{return this\.isGardenEnglish\?en:zh\}/)
  walk(baseParse(template),name)
 }
 for(const name of ['garden-i18n.js','garden.vue']){
  const source=fs.readFileSync(new URL(name,game),'utf8')
  assert.doesNotMatch(source,/display-language|translate(?:Text|Job|Display)|fetch\([^)]*translat|qihe_zhiyang_garden_locale/)
 }
})
test('English artwork selects the matching world and building atlas with the same readiness keys and unchanged Chinese URLs',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('artwork-manifest.json',game)))
 const englishArt=JSON.parse(fs.readFileSync(new URL('artwork-en-manifest.json',game)))
 assert.deepEqual(Object.keys(englishArt),['world']);assert.equal(Object.keys(manifest).length,13)
 assert.equal(englishArt.world.width,manifest.world.width);assert.equal(englishArt.world.height,manifest.world.height)
 assert.notEqual(englishArt.world.filename,manifest.world.filename)
 const source=fs.readFileSync(new URL('artwork.js',game),'utf8')
 assert.deepEqual(Object.keys(ATLAS_ENGLISH_ARTWORK),['atlasBuildingSkins']);assert.notEqual(ATLAS_ENGLISH_ARTWORK.atlasBuildingSkins.url,ATLAS_ARTWORK.atlasBuildingSkins.url)
 assert.match(source,/completeManifest, \.\.\.englishManifest, \.\.\.ATLAS_ENGLISH_ARTWORK/);assert.match(source,/publicArtCache\(language\)/)
})
