import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import chinese from '../../../mobile/pages/herb-garden/editions/zh-CN.js'
const root=path.resolve(import.meta.dirname,'../../..')
const release=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json')))
test('the actual WeChat Chinese module keeps every key/value while storing identity strings once',()=>{
 const file=path.join(root,'.build/mobile',release.version,'mp-weixin/pages/herb-garden/editions/zh-CN.js')
 const code=fs.readFileSync(file,'utf8'),sandbox={exports:{}}
 vm.runInNewContext(code,sandbox)
 const values=Object.values(sandbox.exports).find(v=>v&&typeof v==='object')
 assert.ok(values)
 assert.deepEqual(Object.keys(values),Object.keys(chinese))
 for(const key of Object.keys(chinese))assert.equal(values[key],chinese[key],key)
 assert.ok(Buffer.byteLength(code)<110000,'WeChat analysis still counts duplicated Chinese identity values')
})
