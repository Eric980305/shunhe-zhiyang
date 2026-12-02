// Screen coordinates come from the current native view, not artwork guesses.
export function validGuideRect(rect){return !!rect && ['left','top','width','height'].every(k=>Number.isFinite(rect[k])) && rect.width>0 && rect.height>0}
export function spotlightLayout(rect,{width,height,top=8,bottom=8}){
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n)),cardWidth=Math.min(340,width-24),left=(width-cardWidth)/2
 const safeTop=Math.max(8,top),safeBottom=height-Math.max(8,bottom),space=safeBottom-safeTop
 if(!validGuideRect(rect))return {hole:null,shades:[{left:0,top:0,width,height}],card:{left,top:safeTop+Math.max(0,(space-220)/2),width:cardWidth,height:Math.min(220,space)},placement:'none',arrowLeft:0}
 const x=clamp(rect.left-6,2,width-2),y=clamp(rect.top-6,2,height-2),right=clamp(rect.left+rect.width+6,x,width-2),end=clamp(rect.top+rect.height+6,y,height-2)
 const hole={left:x,top:y,width:right-x,height:end-y},below=safeBottom-end-14,above=y-safeTop-14
 const placement=below>=220 || below>=above?'below':'above',available=Math.max(0,placement==='below'?below:above),cardHeight=Math.min(220,available)
 const cardLeft=clamp(x+hole.width/2-cardWidth/2,12,width-cardWidth-12)
 const card={left:cardLeft,top:placement==='below'?end+14:y-14-cardHeight,width:cardWidth,height:cardHeight}
 return {hole,placement,card,arrowLeft:clamp(x+hole.width/2-cardLeft,20,cardWidth-20),shades:[{left:0,top:0,width,height:y},{left:0,top:y,width:x,height:hole.height},{left:right,top:y,width:width-right,height:hole.height},{left:0,top:end,width,height:height-end}]}
}
