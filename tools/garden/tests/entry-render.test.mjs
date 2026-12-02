import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const build=process.env.GARDEN_RENDER_BUILD || path.join(root,'mobile/unpackage/dist/build/mp-weixin')
const wxml=fs.readFileSync(path.join(build,'pages/herb-garden/garden.wxml'),'utf8')
const wxss=fs.readFileSync(path.join(build,'pages/herb-garden/garden.wxss'),'utf8')

// WXML exists before the first JS setData. Every dynamic class/if binding is
// still undefined then; only unconditional native nodes and base WXSS apply.
function baseStyle(name){
 const all=[...wxss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].split(',').some(s=>new RegExp('^\\.'+name+'(?:\\.[a-z]+-v-[\\da-f]+)?$').test(s.trim())))
 return Object.assign({},...all.map(m=>Object.fromEntries(m[2].split(';').filter(Boolean).map(d=>{const at=d.indexOf(':');return [d.slice(0,at).trim(),d.slice(at+1).trim()]}))))
}
test('Native first frame never exposes gameplay before the first state bridge update',()=>{
 const style=baseStyle('game-surface')
 assert.ok(style.visibility==='hidden' || style.display==='none' || Number(style.opacity)===0,
  'Game surface is visible with empty initial WXML data; preparing class arrives only after setData')
})
test('Native first frame has an opaque loading cover before component props arrive',()=>{
 assert.ok(/<view[^>]*class="[^"]*entry-cover[^>]*>/.test(wxml),'Opaque native loading cover is missing')
 const style=baseStyle('entry-cover')
 assert.equal(style.position,'fixed');assert.notEqual(style.visibility,'hidden')
 assert.ok(style.background || style['background-color'],'Loading cover must paint without JS data or image assets')
 assert.match(wxml,/entry-boot-progress/,'First-frame progress skeleton must paint before locale data arrives')
 assert.doesNotMatch(wxml,/正在加载中|本草药园/,'First-frame WXML must not flash Chinese labels for an English account')
})
test('Decoration artwork and its flower badge share a stacking context below crop interaction layers',()=>{
 const style=baseStyle('decoration-layer')
 assert.equal(style.position,'absolute');assert.ok(Number(style['z-index'])<10)
 assert.ok(/class="[^"\n]*decoration-layer/.test(wxml))
})
