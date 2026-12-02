import { RULES } from './catalog.js'

export function gardenWindowMetrics(info, webPlatform = false) {
 return {
  windowWidth: info.windowWidth || 390, windowHeight: info.windowHeight || 844,
  safeTop: webPlatform ? 0 : info.statusBarHeight || info.safeAreaInsets?.top || info.safeArea?.top || 0,
  safeBottom: webPlatform ? 0 : Math.max(0, info.safeAreaInsets?.bottom ?? ((info.screenHeight || 0) - (info.safeArea?.bottom || info.screenHeight || 0)))
 }
}

// Keep a small, scrollable chooser attached to the tapped plot, inside the scene.
export function seedPickerLayout(tile, width, height, safeTop, safeBottom, count) {
 const margin = 12, panelWidth = Math.min(276, width - margin * 2)
 const anchorTop = tile.y - 24, minimumTop = safeTop + 8
 const availableAbove = anchorTop - minimumTop
 const above = availableAbove >= 154
 const available = above ? availableAbove : height - safeBottom - 100 - tile.y - 24
 const panelHeight = Math.min(248, Math.max(140, available), 88 + Math.max(1, Math.min(count, 3)) * 52)
 const left = Math.max(margin, Math.min(width - panelWidth - margin, tile.x - 24))
 return {
  left, top: above ? anchorTop - panelHeight : tile.y + 24,
  width: panelWidth, height: panelHeight, listHeight: panelHeight - 88,
  arrowLeft: Math.max(16, Math.min(panelWidth - 16, tile.x - left)),
  placement: above ? 'above' : 'below'
 }
}

// Visible bounds in each 192px atlas cell (alpha >=40). Ignore transparent
// margins so labels really sit above the herb, rather than above an empty frame.
const CROP_BOUNDS = [[42,39,181,176],[32,39,170,176],[18,32,160,177],[10,31,160,176],[36,18,177,166],[26,17,176,166],[12,16,192,166],[0,16,167,192],[20,17,179,192],[22,1,170,192],[2,3,175,192],[15,0,158,158],[31,0,176,162]]
export function cropLabelPosition(plantSize, sprite, artworkVisible = true) {
 const [left,top,right] = artworkVisible && CROP_BOUNDS[sprite] || [0,0,192]
 return { bottom: plantSize * (1 - top / 192) - 5 + 4, left: plantSize * ((left + right) / 384 - .5) }
}

// Honor the existing server batch limit and any older protected inventory.
// A custom quantity is validated before creating any spending command.
export function saleAvailability(state, itemId) {
 const stock = state.items[itemId] || 0
 const protectedCount = Math.min(stock, state.reserved[itemId] || 0)
 const available = Math.max(0, stock - protectedCount)
 return { stock, protectedCount, available, maximum: Math.min(RULES.maxBatch, available) }
}
export function saleQuote(value, maximum, price) {
 const text = String(value).trim()
 if (!/^[1-9]\d*$/.test(text)) return { valid: false, count: 0, total: 0, error: '请输入大于0的整数。' }
 const count = Number(text)
 if (!Number.isSafeInteger(count) || count > maximum) return { valid: false, count: 0, total: 0, error: '本次最多可出售' + maximum + '份。' }
 return { valid: true, count, total: count * price, error: '' }
}
