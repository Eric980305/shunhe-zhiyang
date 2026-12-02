import { HERB_CATALOG } from './herb-catalog.js'
const ids = new Set(HERB_CATALOG.map(item => item.id))
const key = owner => 'wellness_garden_arrival_receipts_v1:' + encodeURIComponent(owner)
export function readArrivalReceipts(storage, owner) {
 const value = storage.getStorageSync(key(owner))
 return { departure: value?.departure && typeof value.departure.visitId === 'string' && /^[\da-f-]{36}$/i.test(value.departure.visitId) ? value.departure : null,
  seen: Array.isArray(value?.seen) ? [...new Set(value.seen.filter(id => ids.has(id)))].slice(0, ids.size) : [],
  acknowledgements: Array.isArray(value?.acknowledgements) ? value.acknowledgements.filter(id => typeof id === 'string' && /^[\da-f-]{36}$/i.test(id)).slice(-64) : [] }
}
export function rememberArrivalNotice(storage, owner, notice) {
 const receipts = readArrivalReceipts(storage, owner)
 receipts.seen = [...new Set([...receipts.seen, ...notice.herbs.filter(id => ids.has(id))])]
 receipts.acknowledgements = [...new Set([...receipts.acknowledgements, notice.id])].slice(-64)
 storage.setStorageSync(key(owner), receipts)
 return receipts
}
export function finishArrivalAcknowledgement(storage, owner, noticeId) {
 const receipts = readArrivalReceipts(storage, owner)
 receipts.acknowledgements = receipts.acknowledgements.filter(id => id !== noticeId)
 storage.setStorageSync(key(owner), receipts)
}
export function rememberGardenDeparture(storage, owner, visitId, at) {
 const receipts = readArrivalReceipts(storage, owner)
 receipts.departure = { visitId, at }; storage.setStorageSync(key(owner), receipts)
}
export function finishGardenDeparture(storage, owner, visitId) {
 const receipts = readArrivalReceipts(storage, owner)
 if (receipts.departure?.visitId === visitId) { receipts.departure = null; storage.setStorageSync(key(owner), receipts) }
}
