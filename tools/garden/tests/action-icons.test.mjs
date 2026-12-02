import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import crypto from 'node:crypto'
import {createRequire} from 'node:module'
import test from 'node:test'
const root=path.resolve(import.meta.dirname,'../../..'),game=path.join(root,'mobile/pages/herb-garden')
const source=fs.readFileSync(path.join(game,'GardenActionIcon.vue'),'utf8')
const require=createRequire(import.meta.url)
const {baseParse}=require(path.join(root,'mobile/tools/app-compiler/node_modules/@vue/compiler-dom'))
const context={}
vm.runInNewContext(source.match(/<script>([\s\S]*?)<\/script>/)[1].replace('export default','definition =')+'\nnames=Object.keys(icons)',context)
const sha=data=>crypto.createHash('sha256').update(data).digest('hex')

// Read the bundled font's Unicode BMP cmap rather than assuming its private
// codepoints still correspond to available glyphs after asset packaging.
function glyphInFont(font,codepoint){
 let cmap
 for(let i=0;i<font.readUInt16BE(4);i++){
  const at=12+i*16
  if(font.toString('ascii',at,at+4)==='cmap')cmap=font.readUInt32BE(at+8)
 }
 assert.ok(cmap,'Font must contain a cmap table')
 for(let i=0;i<font.readUInt16BE(cmap+2);i++){
  const at=cmap+font.readUInt32BE(cmap+4+i*8+4)
  if(font.readUInt16BE(at)!==4)continue
  const count=font.readUInt16BE(at+6)/2,end=at+14,start=end+2*count+2,delta=start+2*count,range=delta+2*count
  for(let n=0;n<count;n++){
   const first=font.readUInt16BE(start+2*n),last=font.readUInt16BE(end+2*n)
   if(codepoint<first||codepoint>last)continue
   const offset=font.readUInt16BE(range+2*n),change=font.readInt16BE(delta+2*n)
   if(!offset)return (codepoint+change)&65535
   const glyph=font.readUInt16BE(range+2*n+offset+2*(codepoint-first))
   return glyph?(glyph+change)&65535:0
  }
 }
 return 0
}

test('Action icons cannot inherit the English page text family on an App/H5 child root',()=>{
 const template=baseParse(source.slice(source.indexOf('<template>')+10,source.indexOf('</template>')))
 const icon=template.children.find(node=>node.type===1),style=icon.props.find(prop=>prop.type===7&&prop.arg?.content==='style')
 assert.equal(icon.tag,'text');assert.ok(style)
 for(const isGardenEnglish of [false,true]){
  const scope={size:34,isGardenEnglish}
  vm.runInNewContext('style=('+style.exp.content+')',scope)
  assert.equal(scope.style.fontFamily,'garden-uniicons','Glyph font must win over ordinary page typography')
  assert.equal(scope.style.fontSize,'34px');assert.equal(scope.style.width,'34px');assert.equal(scope.style.height,'34px')
 }
 assert.doesNotMatch(source,/gardenCopyMixin|isGardenEnglish|g\(glyph\)/,'Private-use symbols have no translated edition')
 assert.equal(icon.props.some(prop=>prop.type===7&&prop.arg?.content==='class'),false,'Do not apply a language typography class to the symbol root')
})
test('All eleven shared action types have real glyphs in the bundled font',()=>{
 const font=fs.readFileSync(path.join(game,'assets/uniicons.ttf'))
 assert.deepEqual(Array.from(context.names).sort(),['back','check','close','edit','eye','flower','forward','gift','hide','recall','rotate'].sort())
 for(const type of context.names){
  const glyph=context.definition.computed.glyph.call({type})
  assert.equal(Array.from(glyph).length,1,type)
  assert.ok(glyphInFont(font,glyph.codePointAt(0)),type+' must not become a missing-glyph box')
 }
 assert.equal(context.definition.computed.glyph.call({type:'unknown'}),context.definition.computed.glyph.call({type:'edit'}))
})
test('App and H5 CSS resolve to the exact bundled icon font without a remote font request',()=>{
 const release=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json')))
 const expected=sha(fs.readFileSync(path.join(game,'assets/uniicons.ttf')))
 for(const platform of ['www','h5']){
  const base=path.join(root,'.build/mobile',release.version,platform)
  const styles=fs.readdirSync(base,{recursive:true}).filter(name=>name.endsWith('.css'))
  const faces=styles.flatMap(name=>{
   const css=fs.readFileSync(path.join(base,name),'utf8')
   return Array.from(css.matchAll(/@font-face\{font-family:garden-uniicons;src:url\(([^)]+)\)/g),match=>({name,url:match[1]}))
  })
  assert.equal(faces.length,1,platform)
  const {name,url}=faces[0];assert.doesNotMatch(url,/^(https?:|data:)/)
  const asset=url.startsWith('/')?path.join(base,url.slice(1)):path.resolve(base,path.dirname(name),url)
  assert.equal(sha(fs.readFileSync(asset)),expected,platform+' must retain the reviewed glyph data')
 }
})
test('No other garden control declares an independent private-use icon font',()=>{
 for(const name of fs.readdirSync(game).filter(name=>/\.(js|vue)$/.test(name)&&name!=='GardenActionIcon.vue')){
  const text=fs.readFileSync(path.join(game,name),'utf8')
  assert.doesNotMatch(text,/@font-face|\\u[eE][0-9a-fA-F]{3}|[\uE000-\uF8FF]/,name)
 }
})
