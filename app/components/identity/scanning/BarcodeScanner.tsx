"use client";
import React,{useState,type FormEvent} from "react";
import RecordCodeCapture from "./RecordCodeCapture";
export function BarcodeScanner({onValue,disabled=false}:{onValue:(v:string)=>void|Promise<void>;disabled?:boolean}){
 const [v,setV]=useState("");const submit=async(e:FormEvent)=>{e.preventDefault();if(!v.trim()||disabled)return;const value=v.trim();setV("");await onValue(value);};
 return <section style={{display:"grid",gap:8}}><form onSubmit={submit} style={{display:"flex",gap:8}}><input autoFocus autoComplete="off" maxLength={2048} aria-label="Barcode reference" value={v} onChange={e=>setV(e.target.value)} disabled={disabled} placeholder="Scan or type reference" style={{flex:1,minWidth:0}}/><button disabled={disabled||!v.trim()}>Find</button></form><RecordCodeCapture mode="barcode" disabled={disabled} onValue={onValue}/></section>;
}
export default BarcodeScanner;
