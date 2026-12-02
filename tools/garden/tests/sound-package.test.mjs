import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import test from 'node:test'
const root=path.resolve(import.meta.dirname,'../../..')
const version=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json'))).version
const build=path.join(root,'.build/mobile',version)
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
test('App bundles the two actual WAVs; H5 and WeChat add no packaged media for sound',()=>{
 for(const platform of ['www','h5','mp-weixin']){
  const directory=path.join(build,platform),waves=fs.readdirSync(directory,{recursive:true}).filter(n=>n.endsWith('.wav'))
  assert.equal(waves.length,platform==='www'?2:0,platform)
  for(const name of waves){
   const kind=name.includes('harvest')?'harvest':'reward'
   assert.equal(sha(fs.readFileSync(path.join(directory,name))),sha(fs.readFileSync(path.join(root,'mobile/pages/herb-garden/assets/sounds/garden-'+kind+'-v1.wav'))))
  }
 }
 const sizes=JSON.parse(fs.readFileSync(path.join(build,'wechat-size.json')))
 assert.equal(sizes.mediaBytes - (['3.0.36','3.0.37', '3.0.38'].includes(version)?sizes.clinicMediaBytes:0),['3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(version) ? 199661 : version === '3.0.5' ? 199845 : ['3.0.3', '3.0.4'].includes(version) ? 199979 : ['3.0.1', '3.0.2'].includes(version) ? 199802 : version === '3.0.0' ? 197398 : 199492);assert.ok(sizes.mediaBytes-(sizes.clinicMediaBytes || 0)<200000);assert.ok((sizes.clinicMediaBytes || 0)<600000);assert.ok(sizes.game<2*1024**2)
})
test('Phone preview explicitly retains every sound dependency and its switch remains in the manual',()=>{
 const config=JSON.parse(fs.readFileSync(path.join(build,'mp-weixin/project.config.json')))
 for(const file of ['garden-sound-pcm.js','garden-sound-player.js','garden-sound-platform.js','garden-sound-ui.js']){
  assert.ok(config.packOptions.include.some(rule=>rule.type==='file'&&rule.value==='pages/herb-garden/'+file))
  assert.ok(fs.statSync(path.join(build,'mp-weixin/pages/herb-garden',file)).size>0)
 }
 const template=fs.readFileSync(path.join(build,'mp-weixin/pages/herb-garden/garden.wxml'),'utf8')
 assert.match(template,/<switch[^>]*sound-switch[^>]*bindchange=/)
})
