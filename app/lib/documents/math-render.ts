import {mathIsEmpty,type MathNode} from "./rich-document";
export type MathElement={tag:string;attrs?:Record<string,string>;text?:string;children?:MathElement[]};
const el=(tag:string,children:MathElement[] = [],attrs?:Record<string,string>):MathElement=>({tag,children,...(attrs?{attrs}:{})});
const token=(tag:string,text:string):MathElement=>({tag,text});
const op=(text:string)=>token("mo",text);
/** Only fixed MathML tags/attributes, with all input inserted as text nodes.
 * Both the React preview and print window use this same structure. */
function node(n:MathNode):MathElement{
 if(n.kind==="text"){
  if(!n.value.trim())return token("mi","□");
  const parts=n.value.match(/\s+|\d+(?:\.\d+)?|[\p{L}\p{M}]+|./gu)??[];
  const mapped=parts.map(v=>/^\s+$/.test(v)?el("mspace",[],{width:"0.25em"}):/^\d+(?:\.\d+)?$/.test(v)?token("mn",v):/^[+−\-×÷=<>≤≥≠≈±·∠∈∪∩→⇌()[\]|,;:]$/.test(v)?op(v):/^\p{L}\p{M}*$/u.test(v)||/^(sin|cos|tan|log|ln|lim|exp)$/.test(v)?token("mi",v):token("mtext",v));
  return mapped.length===1?mapped[0]:el("mrow",mapped);
 }
 const p=n.children.map(node),a=p[0],b=p[1],c=p[2];
 switch(n.kind){
  case "row":return el("mrow",p);
  case "fraction":return el("mfrac",[a,b]);
  case "root":return mathIsEmpty(n.children[1])?el("msqrt",[a]):el("mroot",[a,b]);
  case "power":return el("msup",[a,b]);
  case "subscript":return el("msub",[a,b]);
  case "subsup":return el("msubsup",[a,b,c]);
  case "scientific":return el("mrow",[a,op("×"),el("msup",[token("mn","10"),b])]);
  case "matrix":{
   const cols=n.columns??1;
   return el("mrow",[op("["),el("mtable",Array.from({length:p.length/cols},(_,r)=>el("mtr",p.slice(r*cols,(r+1)*cols).map(cell=>el("mtd",[cell]))))),op("]")]);
  }
  case "sum":return el("mrow",[el("munderover",[op("∑"),b,c]),a]);
  case "integral":return el("mrow",[mathIsEmpty(n.children[1])&&mathIsEmpty(n.children[2])?op("∫"):el("msubsup",[op("∫"),b,c]),a]);
  case "brackets":return el("mrow",[op("("),a,op(")")]);
 }
}
export function mathElement(n:MathNode):MathElement{return el("math",[node(n)],{display:"block","aria-label": "Equation"});}
export function createMathElement(doc:Document,n:MathNode):Element{
 const build=(e:MathElement):Element=>{
  const result=doc.createElementNS("http://www.w3.org/1998/Math/MathML",e.tag);
  for(const [key,value] of Object.entries(e.attrs??{}))result.setAttribute(key,value);
  if(e.text!==undefined)result.textContent=e.text;
  for(const child of e.children??[])result.appendChild(build(child));
  return result;
 };
 return build(mathElement(n));
}
/** Native Office Math Markup Language. No arbitrary XML from user input. */
export function mathOfficeXml(n:MathNode,escape:(s:string)=>string):string{
 const run=(v:string)=>'<m:r><m:t xml:space="preserve">'+escape(v||"□")+'</m:t></m:r>';
 const arg=(tag:string,body:string)=>"<m:"+tag+">"+body+"</m:"+tag+">";
 const delimiter=(body:string,open:string,close:string)=>'<m:d><m:dPr><m:begChr m:val="'+open+'"/><m:endChr m:val="'+close+'"/></m:dPr>'+arg("e",body)+'</m:d>';
 function emit(n:MathNode):string{
  if(n.kind==="text")return run(n.value);
  const p=n.children.map(emit),a=p[0],b=p[1],c=p[2];
  switch(n.kind){
   case "row":return p.join("");
   case "fraction":return '<m:f>'+arg("num",a)+arg("den",b)+'</m:f>';
   case "root":{const hidden=mathIsEmpty(n.children[1]);return '<m:rad><m:radPr><m:degHide m:val="'+(hidden?"1":"0")+'"/></m:radPr>'+arg("deg",hidden?"":b)+arg("e",a)+'</m:rad>';}
   case "power":return '<m:sSup>'+arg("e",a)+arg("sup",b)+'</m:sSup>';
   case "subscript":return '<m:sSub>'+arg("e",a)+arg("sub",b)+'</m:sSub>';
   case "subsup":return '<m:sSubSup>'+arg("e",a)+arg("sub",b)+arg("sup",c)+'</m:sSubSup>';
   case "scientific":return a+run(" × ")+'<m:sSup>'+arg("e",run("10"))+arg("sup",b)+'</m:sSup>';
   case "matrix":{
    const cols=n.columns??1;
    const rows=Array.from({length:p.length/cols},(_,r)=>arg("mr",p.slice(r*cols,(r+1)*cols).map(cell=>arg("e",cell)).join(""))).join("");
    return delimiter(arg("m",rows),"[","]");
   }
   case "sum":case "integral":{
    const hidden=n.kind==="integral"&&mathIsEmpty(n.children[1])&&mathIsEmpty(n.children[2]);
    return '<m:nary><m:naryPr><m:chr m:val="'+(n.kind==="sum"?"∑":"∫")+'"/><m:limLoc m:val="'+(n.kind==="sum"?"undOvr":"subSup")+'"/><m:subHide m:val="'+(hidden?"1":"0")+'"/><m:supHide m:val="'+(hidden?"1":"0")+'"/></m:naryPr>'+arg("sub",hidden?"":b)+arg("sup",hidden?"":c)+arg("e",a)+'</m:nary>';
   }
   case "brackets":return delimiter(a,"(",")");
  }
 }
 return emit(n);
}
