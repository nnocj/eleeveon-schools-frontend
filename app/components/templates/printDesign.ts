import {loadPrintedTemplateFonts} from "../../lib/template-art/fonts";
/** Print an isolated, measured design without changing the original report print path. */
export async function printDesign(source: HTMLElement, width: number, height: number): Promise<void> {
  if (![width,height].every(n=>Number.isFinite(n)&&n>=40&&n<=500)) throw new Error('Invalid paper dimensions.');
  const w=window.open('','_blank');
  if(!w) throw new Error('Allow pop-ups to print the custom design.');
  try {
    const doc=w.document;
    doc.title='Custom document';
    const css=doc.createElement('style');
    css.textContent=`@page{size:${width}mm ${height}mm;margin:0} html,body{margin:0;padding:0} *{print-color-adjust:exact;-webkit-print-color-adjust:exact} table{border-collapse:collapse}`;
    doc.head.append(css);
    const page=doc.importNode(source,true);
    Object.assign(page.style,{width:`${width}mm`,height:`${height}mm`,aspectRatio:'auto',overflow:'hidden'});
    doc.body.append(page);
    await Promise.all(Array.from(doc.images).map(i=>i.decode()));
    await loadPrintedTemplateFonts(doc);await doc.fonts.ready;
    const overflow=Array.from(page.children).some(e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2);
    if(overflow) throw new Error('Some content exceeds its design box. Enlarge the affected elements before printing.');
    w.focus();w.print();
  } catch(error){w.close();throw error;}
}
