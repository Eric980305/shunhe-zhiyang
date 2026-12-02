import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import test from 'node:test'
const root=path.resolve(import.meta.dirname,'../../..')
const client=path.join(root,'mobile')
const release=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json')))
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
test('HD originals retain their exact format/hash while WeChat keeps real-image cropping', () => {
 const output = path.join(root,'.build/mobile',release.version,'mp-weixin/pages/herb-garden')
 const art=path.join(client,'pages/herb-garden')
 const manifest=JSON.parse(fs.readFileSync(path.join(art,'artwork-manifest.json')))
 assert.equal(fs.readFileSync(path.join(art,'assets/garden.jpg')).subarray(0,3).toString('hex'),'ffd8ff')
 assert.equal(fs.readFileSync(path.join(art,'assets/sprites.png')).subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 for(const item of Object.values(manifest)) assert.equal(sha(path.join(art,'assets',item.file)),item.sha256)
 const template=fs.readFileSync(path.join(output,'GardenSprite.wxml'),'utf8')
 assert.match(template,/binderror=/)
 assert.match(template,/bindload=/)
 const sprite=fs.readFileSync(path.join(output,'GardenSprite.js'),'utf8')
 assert.match(sprite,/herbFrame\(this.index,this.stage\)/);assert.match(sprite,/(?:this.size\*[a-z]+|4\*this.size)\+"px"/)
 assert.doesNotMatch(sprite,/herbs-atlas\.jpg/);const stages=fs.readFileSync(path.join(output,'sprite-art.js'),'utf8');assert.match(stages,/columns:3,rows:6/);assert.match(stages,/herbs-[a-f0-9]{64}\.png/)
})
