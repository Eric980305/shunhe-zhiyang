import { ECONOMY_RULES } from './catalog.js'
export const TOOLS = [
 { id: 'compost', name: '草木肥', icon: '肥', price: 10, unlock: 1, seconds: 30, target: 'plot', description: '用于一畦正在生长的药材，缩短30秒游戏等待时间。' },
 { id: 'work_token', name: '加工加速券', icon: '券', price: 16, unlock: 1, seconds: 30, target: 'job', description: '用于一个未完成的药坊任务，推进30秒游戏加工进度。' }
]
export const SHOP_RULES = { revision: 2, tools: TOOLS, purchaseLimit: 'affordable-coins', autoPlant: 'owned-seed-price-desc', economy:ECONOMY_RULES }
export const toolFor = id => TOOLS.find(tool => tool.id === id)
export const matchesShopRules = rules => !!rules && rules.revision === SHOP_RULES.revision && JSON.stringify(rules.tools) === JSON.stringify(TOOLS) && rules.purchaseLimit === SHOP_RULES.purchaseLimit && rules.autoPlant === SHOP_RULES.autoPlant && JSON.stringify(rules.economy)===JSON.stringify(ECONOMY_RULES)

// Purchase limits come only from current currency, never from sale/batch limits.
export function purchaseMaximum(coins, price) {
 return Number.isSafeInteger(coins) && coins >= 0 && Number.isSafeInteger(price) && price > 0 ? Math.floor(coins / price) : 0
}
export function purchaseQuote(value, maximum, price) {
 const text = String(value).trim(), count = Number(text)
 if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(count)) return { valid: false, count: 0, total: 0, error: '请输入大于0的整数。' }
 if (count > maximum) return { valid: false, count: 0, total: 0, error: maximum ? '当前铜钱最多可买' + maximum + '份。' : '铜钱不足，暂时无法购买。' }
 return { valid: true, count, total: count * price, error: '' }
}
