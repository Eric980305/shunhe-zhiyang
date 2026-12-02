// The artwork is 1024x1536. Hit regions are normalized to the full image,
// never to the cropped viewport, so they continue to match while panning.
export const LEGACY_BUILDINGS = [
 { id: 'pharmacy', name: '本草药坊', panel: 'pharmacy', x: .015, y: .09, width: .43, height: .235, labelX: .80, labelY: .86 },
 { id: 'clinic', name: '师傅的药堂', panel: 'patients', x: .005, y: .645, width: .40, height: .305, labelX: .66, labelY: .30 }
]
// Signs are painted onto these buildings in the expanded world itself.
export const BUILDINGS = [
 { id: 'pharmacy', name: '本草药坊', panel: 'pharmacy', x: .13, y: .17, width: .41, height: .20 },
 { id: 'clinic', name: '师傅的药堂', panel: 'patients', x: .02, y: .585, width: .39, height: .22 },
 { id: 'market', name: '药苗摊', panel: 'shop', x: .84, y: .27, width: .16, height: .14 }
]
// The outpainted image contains about80% sized landmarks relative to the old
// canvas. Compensate that asset scale while adding actual scenery at its edges;
// never fill a bigger map with an enlarged copy of the previous garden.
export const WORLD_CORE_SCALE = .8
export function sceneGeometry(width, height, expanded = true) {
 const coreWidth = Math.round(Math.max(width * 1.6, height * 1.12 / 1.5))
 const mapWidth = expanded ? Math.round(coreWidth / WORLD_CORE_SCALE) : coreWidth
 const mapHeight = Math.round(mapWidth * 1.5)
 const x = expanded ? -width * .14 : -Math.min(width * .1, (mapWidth - width) / 2)
 const y = expanded ? Math.max(height - mapHeight, Math.min(0, height * .48 - mapHeight * .49)) : (height - mapHeight) / 2
 return { width: mapWidth, height: mapHeight, x, y }
}
export function clampCamera(x, y, width, height, map) {
 return { x: Math.max(width - map.width, Math.min(0, x)), y: Math.max(height - map.height, Math.min(0, y)) }
}
// Fit the home view after moving the field relative to the illustrated world.
// Panning still uses the unmodified image bounds and crop/building coordinates.
export function fieldHomeCamera(width, height, map, tiles) {
 const right = Math.max(...tiles.map(tile => tile.x + map.x + tile.width / 2))
 return clampCamera(map.x - Math.max(0, right - (width - 4)), map.y, width, height, map)
}
export function touchPoint(event) {
 const p = event.touches?.[0] || event.changedTouches?.[0]
 return p ? { x: p.clientX ?? p.pageX, y: p.clientY ?? p.pageY } : null
}
