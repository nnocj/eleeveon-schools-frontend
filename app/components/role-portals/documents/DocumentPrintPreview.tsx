"use client";
import React,{useEffect,useRef,useState} from "react";
import {openDocumentPrint,type DocumentExportContent} from "../../../lib/documents/documentExport";
/** Render the same measured print pages in the app without opening a browser tab. */
export default function DocumentPrintPreview({source,onClose}:{source:DocumentExportContent;onClose:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null),[error,setError]=useState("");
 const callback=useRef(onClose);callback.current=onClose;
 useEffect(()=>{const win=frame.current?.contentWindow;if(!win)return;try{openDocumentPrint(source,false,win,()=>callback.current());}catch(e){setError(e instanceof Error?e.message:"Unable to open print layout.");}},[source]);
 return <section role="dialog" aria-modal="true" aria-label="Print layout" className="docs-in-app-print"><style>{`.docs-in-app-print{position:fixed;inset:0;z-index:1200;background:var(--surface,#fff);display:flex;flex-direction:column}.docs-in-app-print iframe{border:0;width:100%;flex:1;min-height:0}.docs-in-app-print-error{padding:12px}`}</style>{error&&<div className="docs-in-app-print-error" role="alert">{error} <button type="button" onClick={onClose}>Close</button></div>}<iframe ref={frame} title="Paginated document preview"/></section>;
}
