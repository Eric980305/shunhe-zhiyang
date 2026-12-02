import chinese from './editions/zh-CN.js'
import english from './editions/en-US.js'
import formats from './editions/formats.js'

// Two reviewed editions, selected by the host app's existing locale. This is a
// synchronous presentation lookup: no network calls, translation jobs or writes
// to catalog objects, account state, saved orders or garden progress.
export function gardenLanguage(locale) {
 return /^en(?:[-_]|$)/i.test(String(locale || '')) ? 'en-US' : 'zh-CN'
}
const hasChinese = value => /[\u3400-\u9fff]/.test(value)
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const format = (value, args) => value.replace(/\{(\d+)\}/g, (_, i) => args[i] == null ? '' : String(args[i]))
const units = /^(Coins|Ingots|blossoms|units|plots|stations|seedlings|packs|items|views|days)$/
function englishFormat(value, args) {
 const values = args.slice()
 // Inflect controlled quantity slots, never the completed string: a user's
 // chosen name (for example "1 Coins") must remain byte-for-byte unchanged.
 let template = value.replace(/\{(\d+)\}( (?:more )?)(Coins|Ingots|blossoms|units|plots|stations|seedlings|packs|items|views|days)\b/g,
  (match, index, space, noun) => String(values[index]) === '1' ? '{' + index + '}' + space + noun.slice(0, -1) : match)
 template.replace(/\{(\d+)\} \{(\d+)\}/g, (_, count, unit) => {
  if (String(values[count]) === '1' && units.test(String(values[unit]))) values[unit] = values[unit].slice(0, -1)
  return _
 })
 return format(template, values)
}
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const patterns = formats.map(key => {
 const indices = [], chunks = key.split(/(\{\d+\})/g)
 const source = chunks.map(part => {
  const token = part.match(/^\{(\d+)\}$/)
  if (!token) return escape(part)
  indices.push(Number(token[1]))
  return '([\\s\\S]*?)'
 }).join('')
 return { key, indices, regex: new RegExp('^' + source + '$'), weight: key.replace(/\{\d+\}/g, '').length }
}).sort((a, b) => b.weight - a.weight)

function compactEnglish(number) {
 if (number >= 1e9) return Math.floor(number / 1e8) / 10 + 'B'
 if (number >= 1e6) return Math.floor(number / 1e5) / 10 + 'M'
 if (number >= 1e3) return Math.floor(number / 100) / 10 + 'K'
 return String(number)
}

export function gardenText(value, locale = 'zh-CN', args, depth = 0) {
 if (value == null || typeof value !== 'string') return value
 const en = gardenLanguage(locale) === 'en-US', pack = en ? english : chinese
 if (args) return en ? englishFormat(own(pack, value) ? pack[value] : value, args) : format(own(pack, value) ? pack[value] : value, args)
 if (!en || !hasChinese(value)) return value
 if (own(english, value)) return english[value]
 if (depth > 4) return 'Please try again.'
 const amount = value.match(/^([\d.]+)(万|亿)$/)
 if (amount) return compactEnglish(Number(amount[1]) * (amount[2] === '万' ? 1e4 : 1e8))
 for (const pattern of patterns) {
  const match = pattern.regex.exec(value)
  if (!match) continue
  const values = []
  pattern.indices.forEach((index, capture) => { values[index] = index === 0 && /偷走1份|赠你1朵/.test(pattern.key) ? gardenAlias(match[capture + 1], locale) : gardenText(match[capture + 1], locale, undefined, depth + 1) })
  return englishFormat(english[pattern.key], values)
 }
 // Lists and upgrade summaries are assembled by the canonical Chinese model.
 // Their members still resolve to complete, authored English strings.
 for (const separator of ['、', '；']) {
  if (value.includes(separator)) return value.split(separator).filter(Boolean).map(part => gardenText(part, locale, undefined, depth + 1)).join(separator === '、' ? ', ' : '; ')
 }
 // Unexpected server failures must not reveal a mixed-language UI. Known game
 // responses have explicit entries/formats and are checked in edition tests.
 return 'This action is unavailable. Please try again.'
}

export function hasGardenCopy(value) {
 return !hasChinese(String(value)) || own(english, value) || patterns.some(pattern => pattern.regex.test(value))
}

export function gardenAlias(value, locale) {
 // The server adds this role prefix. The account's chosen name after it is
 // user content and stays verbatim, even when it is also the name of an herb.
 return gardenLanguage(locale) === 'en-US' && String(value || '').startsWith('药友-') ? 'Gardener · ' + value.slice(3) : value
}

export const gardenCopyMixin = {
 inject: { gardenEdition: { default: null } },
 computed: {
  isGardenEnglish() { return gardenLanguage(this.gardenEdition ? this.gardenEdition() : this.gardenLanguage) === 'en-US' }
 },
 methods: {
  g(value, args) { return gardenText(value, this.gardenEdition ? this.gardenEdition() : this.gardenLanguage, args) },
  gardenAlias(value) { return gardenAlias(value, this.gardenEdition ? this.gardenEdition() : this.gardenLanguage) }
 }
}
