import {MAX_TABLE_ROWS,MAX_TABLE_COLS,MAX_RICH_TEXT,validateRichDocument,type RichTableBlock} from "./rich-document";
import {parseDelimited,type Delimiter} from "./question-import-table";
export type TableCell={row:number;col:number};
export type TableRange={start:TableCell;end:TableCell};
export type TableAxis="row"|"column";
type TableAction="before"|"after"|"delete"|"previous"|"next"|"clear";
const validInt=(v:number,min:number,max:number)=>Number.isInteger(v)&&v>=min&&v<=max;
export function createTable(id:string,rows:number,cols:number,header=true):RichTableBlock{
 if(!validInt(rows,1,MAX_TABLE_ROWS)||!validInt(cols,1,MAX_TABLE_COLS))throw Error("Use 1–"+MAX_TABLE_ROWS+" rows and 1–"+MAX_TABLE_COLS+" columns.");
 return {id,type:"table",header,rows:Array.from({length:rows},()=>Array(cols).fill(""))};
}
function checked(t:RichTableBlock):RichTableBlock{
 return validateRichDocument({version:1,blocks:[t]}).blocks[0] as RichTableBlock;
}
function checkCell(t:RichTableBlock,cell:TableCell){
 if(!validInt(cell.row,0,t.rows.length-1)||!validInt(cell.col,0,t.rows[0].length-1))throw Error("Choose a valid table cell.");
}
export function resizeDocumentTable(t:RichTableBlock,rows:number,cols:number):RichTableBlock {
 const next=createTable(t.id,rows,cols,t.header);
 for(let r=0;r<t.rows.length;r++)for(let c=0;c<t.rows[r].length;c++){
  if(r>=rows||c>=cols){if(t.rows[r][c]!=="")throw Error("Resizing would remove filled cells. Delete the desired rows or columns explicitly first.");}
  else next.rows[r][c]=t.rows[r][c];
 }
 return checked(next);
}
export function changeTableAxis(t:RichTableBlock,cell:TableCell,axis:TableAxis,action:TableAction){
 checkCell(t,cell);
 const rows=t.rows.map(r=>[...r]),isRow=axis==="row",index=isRow?cell.row:cell.col,count=isRow?rows.length:rows[0].length,max=isRow?MAX_TABLE_ROWS:MAX_TABLE_COLS;
 let nextIndex=index;
 if(action==="before"||action==="after"){
  if(count>=max)throw Error("The table has reached its "+axis+" limit.");
  nextIndex=index+(action==="after"?1:0);
  if(isRow)rows.splice(nextIndex,0,Array(rows[0].length).fill(""));else rows.forEach(r=>r.splice(nextIndex,0,""));
 }else if(action==="delete"){
  if(count<=1)throw Error("Keep at least one "+axis+".");
  if(isRow)rows.splice(index,1);else rows.forEach(r=>r.splice(index,1));
  nextIndex=Math.min(index,count-2);
 }else if(action==="clear"){
  if(isRow)rows[index]=rows[index].map(()=> "");else rows.forEach(r=>{r[index]="";});
 }else{
  nextIndex=index+(action==="previous"?-1:1);
  if(nextIndex<0||nextIndex>=count)return {table:t,cell};
  if(isRow)[rows[index],rows[nextIndex]]=[rows[nextIndex],rows[index]];
  else for(const r of rows)[r[index],r[nextIndex]]=[r[nextIndex],r[index]];
 }
 const table=checked({...t,rows});
 return {table,cell:isRow?{row:nextIndex,col:cell.col}:{row:cell.row,col:nextIndex}};
}
export function transposeDocumentTable(t:RichTableBlock):RichTableBlock{
 if(t.rows[0].length>MAX_TABLE_ROWS||t.rows.length>MAX_TABLE_COLS)throw Error("The transposed table would exceed the column or row limit.");
 return checked({...t,header:false,rows:t.rows[0].map((_,i)=>t.rows.map(r=>r[i]))});
}
/** Quote-aware spreadsheet text import. Preserve blank cells, leading zeros,
 * line breaks and formula-looking text literally. Ragged rows are padded. */
export function parseDocumentTableText(raw:string,delimiter:Delimiter):string[][]{
 if(!raw.length)throw Error("Paste some table data first.");
 if(raw.length>MAX_RICH_TEXT+1000)throw Error("The pasted table is too large.");
 const data=parseDelimited(raw.replace(/^\uFEFF/,""),delimiter).map(r=>r.cells);
 if(!data.length)throw Error("Paste some table data first.");
 const cols=Math.max(...data.map(r=>r.length));
 const table=createTable("table-paste",data.length,cols,false);
 table.rows=data.map(r=>Array.from({length:cols},(_,i)=>r[i]??""));
 return checked(table).rows;
}
export function pasteDocumentTable(t:RichTableBlock,cell:TableCell,data:readonly (readonly string[])[]){
 checkCell(t,cell);
 if(!data.length||!data[0].length||data.some(r=>r.length!==data[0].length))throw Error("Use rectangular table data.");
 const rows=Math.max(t.rows.length,cell.row+data.length),cols=Math.max(t.rows[0].length,cell.col+data[0].length);
 const next=createTable(t.id,rows,cols,t.header);
 for(let r=0;r<t.rows.length;r++)for(let c=0;c<t.rows[r].length;c++)next.rows[r][c]=t.rows[r][c];
 let overwritten=0;
 for(let r=0;r<data.length;r++)for(let c=0;c<data[r].length;c++){
  const a=cell.row+r,b=cell.col+c;const old=next.rows[a][b],value=data[r][c];
  if(old!==""&&old!==value)overwritten++;
  next.rows[a][b]=value;
 }
 return {table:checked(next),overwritten};
}
export function documentTableTsv(t:RichTableBlock,range?:TableRange){
 const start=range?.start??{row:0,col:0},end=range?.end??{row:t.rows.length-1,col:t.rows[0].length-1};checkCell(t,start);checkCell(t,end);
 const a=Math.min(start.row,end.row),b=Math.max(start.row,end.row),c=Math.min(start.col,end.col),d=Math.max(start.col,end.col);
 const quote=(v:string)=>/[\t\r\n"]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
 return t.rows.slice(a,b+1).map(row=>row.slice(c,d+1).map(quote).join("\t")).join("\r\n");
}
export function nextDocumentTableCell(t:RichTableBlock,cell:TableCell,backwards=false):TableCell|null{
 checkCell(t,cell);
 const cols=t.rows[0].length,at=cell.row*cols+cell.col+(backwards?-1:1);
 return at<0||at>=t.rows.length*cols?null:{row:Math.floor(at/cols),col:at%cols};
}
