import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import test from 'node:test'
const root = new URL('../../',import.meta.url)
const release=JSON.parse(readFileSync(new URL('tools/garden/release.json',root)))
const output=new URL('.build/mobile/'+release.version+'/',root)
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')

test('Actual exported WeChat global WXSS avoids the unsupported universal selector that prevents page entry', {skip:!['3.0.0', '3.0.1', '3.0.2', '3.0.3', '3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version)},()=>{
 const css=readFileSync(new URL('mp-weixin/app.wxss',output),'utf8').replace(/\/\*[\s\S]*?\*\//g,'')
 assert.doesNotMatch(css,/(?:^|\})[^{}]*\*[^{}]*\{/)
 assert.match(css,/\.wellness-heading/)
})
test('Shared UI icons pin their real font in all outputs and ship offline font bytes', {skip:!['3.0.0', '3.0.1', '3.0.2', '3.0.3', '3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version)},()=>{
 const template=readFileSync(new URL('mp-weixin/components/AppIcon.wxml',output),'utf8')
 assert.match(template,/style="[^"]*'font-family:' \+ 'wellness-icons'/)
 const expected=new URL('mobile/assets/ui/uniicons.ttf',root)
 assert.equal(sha(expected),sha(new URL('mobile/pages/herb-garden/assets/uniicons.ttf',root)))
 for(const platform of ['h5','mp-weixin','www']) {
  const folder=new URL(platform+'/',output)
  if(platform==='mp-weixin') {
   const css=readFileSync(new URL('components/AppIcon.wxss',folder),'utf8')
   const embedded=css.match(/data:font\/ttf;base64,([^)]*)/)
   assert.ok(embedded,'WeChat font must be embedded offline')
   const miniExpected=release.code>=258?new URL('tools/garden/packaging/app-icons-mini.ttf',root):expected
   assert.equal(createHash('sha256').update(Buffer.from(embedded[1],'base64')).digest('hex'),sha(miniExpected))
  } else {
   const font=readdirSync(folder,{recursive:true}).filter(name=>/uniicons.*\.ttf$/.test(name))
   assert.ok(font.length>0,platform+' font must remain available offline')
   assert.ok(font.some(name=>sha(new URL(name,folder))===sha(expected)),platform+' exact font')
  }
 }
})
