"use client";
import React from "react";
import RecordCodeCapture from "./RecordCodeCapture";
export function QrScanner({onValue,disabled=false}:{onValue:(v:string)=>void|Promise<void>;disabled?:boolean}){return <RecordCodeCapture mode="qr" onValue={onValue} disabled={disabled}/>;}
export default QrScanner;
