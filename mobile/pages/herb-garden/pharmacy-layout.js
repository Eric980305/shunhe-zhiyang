// Reserve four rows even before full expansion so every capacity level fits
// without changing the production surface into a scrolling list.
export function pharmacyLayout(width,height,safeTop=0,safeBottom=0){
 const frameWidth=Math.min(620,width*.98)
 const frameHeight=Math.min(width*1.62,height-safeTop-safeBottom-94)
 const scale=frameWidth/365,taskTop=frameHeight*.22,taskHeight=frameHeight*.59
 const zoneHeading=30,cardGap=5,cardWidth=frameWidth*.42-10
 const cardHeight=Math.min(cardWidth/1.82,(taskHeight-zoneHeading-cardGap*4)/4)
 return {frameWidth,frameHeight,scale,taskTop,taskHeight,zoneHeading,cardGap,cardWidth,cardHeight,
  compact:cardHeight<70,spriteSize:Math.min(cardHeight<70?30:44,cardHeight*.53),
  actionWidth:frameWidth*.29,actionHeight:frameWidth*.29/2.85,
  tabWidth:frameWidth*.35,tabHeight:frameWidth*.35/2.65}
}
