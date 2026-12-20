import { drawingSelection, rotateDrawingObjects, type RichDrawingBlock } from "./rich-document";

/** Positive degrees are clockwise. A single object's absolute orientation
 * and a multi-object selection's relative rotation use the same scene model. */
export function rotateDrawingByAngle(scene:RichDrawingBlock,ids:readonly string[],degrees:number,mode:"absolute"|"relative"):RichDrawingBlock {
 const picked=drawingSelection(scene,ids);
 if(!picked.length)throw Error("Select an object first.");
 if(!Number.isSafeInteger(degrees))throw Error("Enter a whole number of degrees.");
 const selected=scene.objects.filter(o=>picked.includes(o.id));
 if(mode==="absolute"&&selected.length!==1)throw Error("Absolute rotation requires a single object.");
 const delta=(degrees-(mode==="absolute"?selected[0].rotation:0))%360;
 if(!delta)return scene;
 const next=rotateDrawingObjects(scene,picked,delta);
 if(next===scene)throw Error("This rotation cannot fit in the drawing. Reduce the selection size and try again.");
 return next;
}
