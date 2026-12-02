import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import test from 'node:test'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'

const root = new URL('../', import.meta.url)
const config = JSON.parse(readFileSync(new URL('pages.json', root), 'utf8').replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, token => token.startsWith('"') ? token : ' '))

test('All five native tabs ship distinct transparent 81px PNG pairs and keep their existing destinations', () => {
 const expected = ['index', 'learning', 'clinic', 'store', 'profile']
 assert.deepEqual(config.tabBar.list.map(tab => tab.pagePath), expected.map(name => `pages/${name}/${name}`))
 const paths = config.tabBar.list.flatMap(tab => [tab.iconPath, tab.selectedIconPath])
 assert.equal(new Set(paths).size, 10)
 for (const path of paths) {
  const png = readFileSync(new URL(path, root))
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path)
  assert.equal(png.readUInt32BE(16), 81); assert.equal(png.readUInt32BE(20), 81)
  assert.ok(png.includes(Buffer.from('tRNS')), 'Native PNG must retain transparency: ' + path)
  assert.ok(png.byteLength < 40 * 1024)
 }
 for (const tab of config.tabBar.list) assert.notDeepEqual(readFileSync(new URL(tab.iconPath, root)), readFileSync(new URL(tab.selectedIconPath, root)))
 const emitted = new URL('unpackage/dist/build/mp-weixin/app.json', root)
 if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(existsSync(emitted), 'Build WeChat before required QA')
 if (existsSync(emitted) && process.env.WELLNESS_MP_BUILD_QA === '1') {
  const native = JSON.parse(readFileSync(emitted, 'utf8'))
  assert.deepEqual(native.tabBar.list, config.tabBar.list)
  for (const path of paths) assert.deepEqual(readFileSync(new URL('unpackage/dist/build/mp-weixin/' + path, root)), readFileSync(new URL(path, root)))
 }
})

test('Original 39 entries retain China-only bilingual geography with domestic provenance and material-specific context', () => {
 assert.equal(CLINIC_HERBS.length, 42)
 for (const herb of CLINIC_HERBS.slice(0,39)) {
  const entry = herb.distribution
  for (const value of [entry.regions, entry.context, entry.source]) {
   assert.ok(value.zh.length >= 6, herb.id); assert.ok(value.en.length >= 12, herb.id)
   assert.doesNotMatch(value.en, /[\u4e00-\u9fff]/, herb.id)
  }
  assert.doesNotMatch(entry.regions.zh, /国外|海外|日本|印度|俄罗斯|越南|北美|欧洲|非洲/, herb.id)
  const url = new URL(entry.url)
  assert.equal(url.protocol, 'https:'); assert.ok(/\.(cn|edu\.hk|gov\.hk)$/.test(url.hostname) || url.hostname === 'www.yydbzz.com', herb.id)
 }
 const byId = id => CLINIC_HERBS.find(herb => herb.id === id).distribution
 assert.match(byId('baizhu').regions.zh, /浙江、安徽/)
 assert.match(byId('jineijin').context.zh, /家鸡.*动物/)
 assert.match(byId('fuling').context.zh, /菌类.*菌核/)
 assert.match(byId('maiya').context.zh, /大麦.*发芽/)
 assert.match(byId('chuanxiong').regions.zh, /四川.*栽培/)
 assert.match(byId('wuweizi').regions.zh, /北五味子.*辽宁、黑龙江、吉林/)
 assert.deepEqual(byId('guizhi').regions, byId('rougui').regions)
})
