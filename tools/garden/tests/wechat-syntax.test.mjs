import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import vm from 'node:vm'
import {checkWechatSyntax,lowerWechatSyntax} from '../check-wechat-syntax.mjs'

test('Final syntax lowering preserves nullish/falsy values and evaluates getters once',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'wechat-syntax-'))
 const original='exports.read=(obj,key)=>obj?.[key]??"fallback";exports.assign=obj=>{obj.count??=7;return obj.count};exports.call=make=>make()?.value??9;'
 const compatible='module.exports=function(value){return value+1};'
 try{
  fs.writeFileSync(path.join(directory,'modern.js'),original);fs.writeFileSync(path.join(directory,'stable.js'),compatible)
  assert.equal(checkWechatSyntax(directory).passed,false)
  assert.equal(lowerWechatSyntax(directory).convertedFiles,1)
  assert.equal(checkWechatSyntax(directory).passed,true)
  assert.equal(fs.readFileSync(path.join(directory,'stable.js'),'utf8'),compatible)
  const load=code=>{const context={exports:{}};vm.runInNewContext(code,context);return context.exports}
  const before=load(original),after=load(fs.readFileSync(path.join(directory,'modern.js'),'utf8'))
  for(const value of [null,undefined,false,0,'',NaN,3,'药园']){
   assert.deepEqual(after.read({value},'value'),before.read({value},'value'))
   assert.deepEqual(after.assign({count:value}),before.assign({count:value}))
   let calls=0;assert.deepEqual(after.call(()=>{calls++;return {value}}),before.call(()=>({value})));assert.equal(calls,1)
   let reads=0;after.read({get value(){reads++;return value}},'value');assert.equal(reads,1)
  }
  assert.equal(after.read(null,'value'),'fallback');assert.equal(after.call(()=>null),9)
 }finally{fs.rmSync(directory,{recursive:true,force:true})}
})

test('Every actual compiled WeChat module uses preview-compatible syntax',()=>{
 const root=path.resolve(import.meta.dirname,'../../..')
 const release=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json')))
 const report=checkWechatSyntax(path.join(root,'.build/mobile',release.version,'mp-weixin'))
 assert.deepEqual(report.failures,[],JSON.stringify(report.failures))
 assert.ok(report.files>100,'Check all main and garden modules, not just the reported badge')
})
