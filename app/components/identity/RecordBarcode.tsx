"use client";
import React from "react";
import {code128Bars} from "../../lib/identity/code128";
import {barcodeStyle,type BarcodeStyle} from "../../lib/identity/barcode-design";
export default function RecordBarcode({value,style={},className}:{value:string;style?:BarcodeStyle;className?:string}){
 if(!/^\d{42}$/.test(value))return null;
 const cfg=barcodeStyle(style),{bars,width}=code128Bars(value),h=cfg.barcodeShowText?70:55,rotation=cfg.barcodeRotation,vertical=rotation===90||rotation===270;
 return <svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Record lookup barcode" data-record-barcode={value} className={className} viewBox={vertical?`0 0 ${h} ${width}`:`0 0 ${width} ${h}`} preserveAspectRatio="none" style={{display:"block",width:"100%",height:"100%",printColorAdjust:"exact"}}><g transform={rotation===90?`translate(${h} 0) rotate(90)`:rotation===180?`translate(${width} ${h}) rotate(180)`:rotation===270?`translate(0 ${width}) rotate(270)`:undefined}><rect width={width} height={h} fill={cfg.barcodeBackgroundColor}/><g fill={cfg.barcodeForegroundColor} shapeRendering="crispEdges">{bars.map(b=><rect key={b.x} x={b.x} y="2" width={b.width} height="51"/>)}</g>{cfg.barcodeShowText&&<text fontFamily="monospace" fontSize="8" x={width/2} y="65" textAnchor="middle" fill={cfg.barcodeForegroundColor}>{value}</text>}</g></svg>;
}
