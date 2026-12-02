// A contiguous 3 x 4 isometric field. Neighbors share an entire tile edge.
export const FIELD_COLUMNS = 3
export const FIELD_ROWS = 4
export const fieldTileWidth = width => Math.min(width * 0.86, 552) / 3.5
export const fieldShiftX = width => fieldTileWidth(width) / 3
export function farmLayout(width, height, safeTop = 0, safeBottom = 0) {
 // Leave a clear strip beside the west rocks and keep the eastern edge on-screen.
 const tileWidth = fieldTileWidth(width)
 const centerX = width * 0.55
 const tileHeight = tileWidth / 2
 const centerY = Math.min(height - safeBottom - 150, Math.max(height * 0.47, safeTop + 300))
 const originY = centerY - (FIELD_COLUMNS + FIELD_ROWS - 2) * tileHeight / 4
 return Array.from({ length: 12 }, (_, index) => {
  const row = Math.floor(index / FIELD_COLUMNS), column = index % FIELD_COLUMNS
  return { index, row, column, x: centerX + (column - row + 0.5) * tileWidth / 2, y: originY + (column + row) * tileHeight / 2, width: tileWidth, height: tileHeight, side: tileWidth / 2, depth: row + column }
 })
}
