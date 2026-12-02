import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root=path.resolve(import.meta.dirname,'../../..')
const release=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json')))
const build=process.env.GARDEN_RENDER_BUILD||path.join(root,'.build/mobile',release.version,'mp-weixin')
const game=path.join(build,'pages/herb-garden')

test('Native reward overlay stops background gestures but keeps outside dismissal and scrollable cards',()=>{
 const template=fs.readFileSync(path.join(game,'GardenRewardReceipt.wxml'),'utf8')
 assert.match(template,/<view[^>]+class="[^"]*reward-receipt-overlay[^>]+bindtap=/)
 assert.match(template,/<view[^>]+class="[^"]*reward-receipt-overlay[^>]+catchtouchmove=/)
 assert.match(template,/<view[^>]+class="[^"]*reward-receipt-content[^>]+aria-modal="true"[^>]+catchtap=/)
 assert.match(template,/<scroll-view scroll-y[^>]+receipt-scroll/)
 assert.match(template,/<button[^>]+receipt-dismiss[^>]+catchtap=/)
 const css=fs.readFileSync(path.join(game,'GardenRewardReceipt.wxss'),'utf8')
 const overlay=css.match(/\.reward-receipt-overlay[^{}]*\{([^}]+)\}/)[1]
 for(const rule of ['position:fixed','top:0','right:0','bottom:0','left:0','z-index:9000'])assert.ok(overlay.includes(rule),rule)
})
test('Phone preview includes the new reward module and packaged component dependencies',()=>{
 const config=JSON.parse(fs.readFileSync(path.join(build,'project.config.json')))
 assert.ok(config.packOptions.include.some(row=>row.type==='file'&&row.value==='pages/herb-garden/reward-receipt.js'))
 assert.ok(fs.statSync(path.join(game,'reward-receipt.js')).size>0)
 const component=JSON.parse(fs.readFileSync(path.join(game,'GardenRewardReceipt.json')))
 assert.ok(component.usingComponents['garden-sprite'])
 const page=JSON.parse(fs.readFileSync(path.join(game,'garden.json')))
 assert.ok(page.usingComponents['garden-reward-receipt'])
})
