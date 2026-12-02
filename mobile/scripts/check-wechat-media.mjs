import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const MEDIA_LIMIT = 200000
// Stay conservatively below the native strict 200 KiB aggregate recommendation.
export const MEDIA_TOTAL_LIMIT = MEDIA_LIMIT
export const MEDIA_RECOMMENDED_LIMIT = 200 * 1024
const MEDIA = /\.(png|jpe?g|gif|webp|avif|svg|bmp|mp3|wav|ogg|aac|m4a|flac)$/i
const CLINIC_MEDIA = new Set(['pages/herb-garden/static/clinic/interior-v1.jpg','pages/herb-garden/static/clinic/visitors-v1.png','pages/herb-garden/static/clinic/physician-v1.png'])

/** Source static scans omit Web-only folders, matching the uni-app platform export. */
export function auditWechatMedia(directory, { sourceStatic = false } = {}) {
 const files = []
 const visit = folder => {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
   const file = join(folder, entry.name)
   if (entry.isDirectory()) {
    if (sourceStatic && folder === directory && ['web', 'h5'].includes(entry.name)) continue
    visit(file)
   }
   else if (entry.isFile()) files.push({ path: relative(directory, file), bytes: statSync(file).size })
  }
 }
 visit(directory)
 const media = files.filter(file => MEDIA.test(extname(file.path)))
 const mediaBytes = media.reduce((sum, file) => sum + file.bytes, 0)
 const clinic = media.filter(file=>CLINIC_MEDIA.has(file.path))
 const clinicMediaBytes = clinic.reduce((sum,file)=>sum+file.bytes,0)
 const config = join(directory, 'app.json')
 const app = existsSync(config) ? JSON.parse(readFileSync(config, 'utf8')) : {}
 const roots = (app.subPackages || app.subpackages || []).map(pkg => pkg.root.replace(/\/$/, '') + '/')
 const subpackages = roots.map(root => ({ root, bytes: files.filter(file => file.path.startsWith(root)).reduce((sum, file) => sum + file.bytes, 0) }))
 const mainBytes = files.filter(file => !roots.some(root => file.path.startsWith(root))).reduce((sum, file) => sum + file.bytes, 0)
 return { totalBytes: files.reduce((sum, file) => sum + file.bytes, 0), mainBytes, subpackages, media, mediaBytes, clinicMediaBytes, mediaExceeded: mediaBytes > MEDIA_TOTAL_LIMIT, mediaRecommendationExceeded: mediaBytes >= MEDIA_RECOMMENDED_LIMIT, oversized: media.filter(file => file.bytes > MEDIA_LIMIT) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
 const directory = resolve(process.argv[2] || 'unpackage/dist/build/mp-weixin')
 const audit = auditWechatMedia(directory)
 for (const file of audit.oversized) console.error(`Media exceeds ${MEDIA_LIMIT} bytes: ${file.path} (${file.bytes})`)
 if (audit.mediaRecommendationExceeded) console.warn(`Image/audio resources exceed DevTools' 200 KiB recommendation: ${audit.mediaBytes} bytes (project ceiling ${MEDIA_TOTAL_LIMIT})`)
 if (audit.mediaExceeded) console.error(`Total image/audio resources exceed ${MEDIA_TOTAL_LIMIT} bytes: ${audit.mediaBytes} bytes`)
 const packageExceeded = !process.argv.includes('--media-only') && (audit.mainBytes > 2 * 1024 * 1024 || audit.subpackages.some(pkg => pkg.bytes > 2 * 1024 * 1024) || audit.totalBytes > 20 * 1024 * 1024)
 if (packageExceeded) console.error(`Package budget exceeded: main ${audit.mainBytes} bytes; ${JSON.stringify(audit.subpackages)}`)
 if (audit.oversized.length || audit.mediaExceeded || packageExceeded) process.exitCode = 1
 else console.log(`Media check passed: ${audit.media.length} files, total media ${audit.mediaBytes} bytes, largest ${Math.max(0, ...audit.media.map(file => file.bytes))} bytes; main ${audit.mainBytes} bytes; all packages ${audit.totalBytes} bytes`)
}
