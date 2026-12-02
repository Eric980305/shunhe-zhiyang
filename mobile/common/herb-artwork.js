const gardenSprites = 'https://health.linkwise.site/app-assets/herb-garden/sprites-dd6510ac7750451503075bcbf65678068bad40b107bb9eb38a72fede732ec516.png'
export const clinicHerbImageSource = herb => Number.isInteger(herb?.gardenSprite) ? gardenSprites : '/static/clinic/herbs-atlas.jpg'
export function clinicHerbImageStyle(herb) {
 const garden = Number.isInteger(herb?.gardenSprite), columns = garden ? 4 : 6, rows = garden ? 4 : 7, index = garden ? herb.gardenSprite : herb.sprite
 return { width: columns * 100 + '%', height: rows * 100 + '%', left: -(index % columns) * 100 + '%', top: -Math.floor(index / columns) * 100 + '%' }
}
