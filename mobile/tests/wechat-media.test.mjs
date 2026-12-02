import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { auditWechatMedia, MEDIA_LIMIT, MEDIA_TOTAL_LIMIT, MEDIA_RECOMMENDED_LIMIT } from '../scripts/check-wechat-media.mjs'

test('Individual image/audio limits are enforced even when total package fits', () => {
 const folder = mkdtempSync(join(tmpdir(), 'wellness-media-'))
 try {
  mkdirSync(join(folder, 'nested'))
  writeFileSync(join(folder, 'nested', 'image.JPG'), Buffer.alloc(MEDIA_LIMIT + 1))
  writeFileSync(join(folder, 'clip.mp3'), Buffer.alloc(MEDIA_LIMIT + 1))
  writeFileSync(join(folder, 'exact.png'), Buffer.alloc(MEDIA_LIMIT))
  writeFileSync(join(folder, 'code.js'), Buffer.alloc(MEDIA_LIMIT + 1))
  const audit = auditWechatMedia(folder)
  assert.ok(audit.totalBytes < 2 * 1024 * 1024)
  assert.deepEqual(audit.oversized.map(file => file.path).sort(), ['clip.mp3', join('nested', 'image.JPG')])
 } finally { rmSync(folder, { recursive: true }) }
})

test('Every production source media file fits the individual 200 KB budget', () => {
 assert.deepEqual(auditWechatMedia(new URL('../static/', import.meta.url).pathname, { sourceStatic: true }).oversized, [])
})

test('Aggregate images and audio enforce the project ceiling even when every file is small', () => {
 const folder = mkdtempSync(join(tmpdir(), 'wellness-media-total-'))
 try {
  writeFileSync(join(folder, 'scene.jpg'), Buffer.alloc(80000))
  writeFileSync(join(folder, 'portraits.jpg'), Buffer.alloc(80000))
  writeFileSync(join(folder, 'clip.mp3'), Buffer.alloc(40001))
  writeFileSync(join(folder, 'code.js'), Buffer.alloc(300000))
  const audit = auditWechatMedia(folder)
  assert.deepEqual(audit.oversized, [])
  assert.equal(audit.mediaBytes, MEDIA_TOTAL_LIMIT + 1)
  assert.equal(audit.mediaExceeded, true, 'The package budget is aggregate, not only per file')
  writeFileSync(join(folder, 'clip.mp3'), Buffer.alloc(40000))
  const exact = auditWechatMedia(folder)
  assert.equal(exact.mediaBytes, MEDIA_TOTAL_LIMIT)
  assert.equal(exact.mediaExceeded, false, 'Exactly the project ceiling is allowed')
 } finally { rmSync(folder, { recursive: true }) }
})

test('DevTools recommendation threshold remains visible alongside the conservative hard gate', () => {
 const folder = mkdtempSync(join(tmpdir(), 'wellness-media-recommendation-'))
 try {
  writeFileSync(join(folder, 'scene.jpg'), Buffer.alloc(150000))
  writeFileSync(join(folder, 'portraits.jpg'), Buffer.alloc(MEDIA_RECOMMENDED_LIMIT - 150001))
  assert.equal(auditWechatMedia(folder).mediaRecommendationExceeded, false)
  writeFileSync(join(folder, 'portraits.jpg'), Buffer.alloc(MEDIA_RECOMMENDED_LIMIT - 150000))
  const audit = auditWechatMedia(folder)
  assert.equal(audit.mediaRecommendationExceeded, true, 'Official checker requires strictly below 200 KiB')
  assert.equal(audit.mediaExceeded, true)
  assert.deepEqual(audit.oversized, [])
 } finally { rmSync(folder, { recursive: true }) }
})

test('Production source media fit the aggregate project budget', () => {
 const audit = auditWechatMedia(new URL('../static/', import.meta.url).pathname, { sourceStatic: true })
 assert.equal(audit.mediaExceeded, false, 'Image/audio sum must fit, not just its largest file')
})

test('Source scans exclude Web-only platform media while exported packages count every file', () => {
 const folder = mkdtempSync(join(tmpdir(), 'wellness-media-platform-'))
 try {
  mkdirSync(join(folder, 'web')); mkdirSync(join(folder, 'clinic'))
  writeFileSync(join(folder, 'web', 'favicon.png'), Buffer.alloc(MEDIA_TOTAL_LIMIT))
  writeFileSync(join(folder, 'clinic', 'visitor.webp'), Buffer.alloc(1000))
  const source = auditWechatMedia(folder, { sourceStatic: true })
  assert.equal(source.mediaBytes, 1000); assert.equal(source.mediaExceeded, false)
  assert.equal(auditWechatMedia(folder).mediaExceeded, true)
 } finally { rmSync(folder, { recursive: true }) }
})
