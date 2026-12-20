import {drawingBounds,type RichDrawingBlock,type DrawingObject} from "./rich-document";
const MIN_W=240,MAX_W=1000,MIN_H=120,MAX_H=800;
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
function limits(width:number,height:number){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<MIN_W||width>MAX_W||height<MIN_H||height>MAX_H)throw Error("Use a width of 240–1000 and height of 120–800 drawing pixels.");
}
function translate(objects:readonly DrawingObject[],dx:number,dy:number){
 return objects.map(o=>({...o,x:o.x+dx,y:o.y+dy}));
}
function verifyFrame(scene:RichDrawingBlock){
 const b=drawingBounds(scene.objects);
 if(scene.objects.length&&(b.x< -1.5||b.y< -1.5||b.x+b.width>scene.width+1.5||b.y+b.height>scene.height+1.5))throw Error("The selected canvas would clip objects. Choose a larger size or fit to content.");
 return scene;
}
/** Resize the drawing frame only; all shape sizes and rotations remain intact. */
export function resizeDrawingFrame(scene:RichDrawingBlock,width:number,height:number,anchor:"top_left"|"center"):RichDrawingBlock {
 limits(width,height);
 if(scene.width===width&&scene.height===height)return scene;
 const dx=anchor==="center"?Math.round((width-scene.width)/2):0,dy=anchor==="center"?Math.round((height-scene.height)/2):0;
 return verifyFrame({...scene,width,height,objects:translate(scene.objects,dx,dy)});
}
/** Crop empty space around visible rotated objects, keeping an explicit margin
 * for their strokes; never shrink or distort the source objects. */
export function fitDrawingFrame(scene:RichDrawingBlock,padding=24):RichDrawingBlock{
 if(!scene.objects.length)throw Error("Add an object before fitting the drawing.");
 if(!Number.isInteger(padding)||padding<8||padding>60)throw Error("Choose a margin of 8–60 pixels.");
 const b=drawingBounds(scene.objects),stroke=Math.max(...scene.objects.map(o=>o.strokeWidth))/2;
 const margin=padding+stroke,left=Math.floor(b.x-margin),top=Math.floor(b.y-margin),right=Math.ceil(b.x+b.width+margin),bottom=Math.ceil(b.y+b.height+margin);
 const width=clamp(right-left,MIN_W,MAX_W),height=clamp(bottom-top,MIN_H,MAX_H);
 const dx=Math.round(width/2-(b.x+b.width/2)),dy=Math.round(height/2-(b.y+b.height/2));
 return verifyFrame({...scene,width,height,objects:translate(scene.objects,dx,dy)});
}
