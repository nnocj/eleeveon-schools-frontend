"use client";
import React,{useEffect,useRef,useState} from "react";
import jsQR from "jsqr";
import {decodeCode128Image} from "../../../lib/identity/code128";
type Detector={detect:(input:CanvasImageSource)=>Promise<{rawValue:string;format?:string}[]>};
type DetectorClass={new(o:{formats:string[]}):Detector;getSupportedFormats?:()=>Promise<string[]>};
export async function makeDetector(mode:"all"|"qr"|"barcode"){
 const C=(globalThis as unknown as {BarcodeDetector?:DetectorClass}).BarcodeDetector;if(!C)return null;
 try{const supported=await C.getSupportedFormats?.()??[],wanted=mode==="qr"?["qr_code"]:mode==="barcode"?["code_128","data_matrix"]:["qr_code","code_128","data_matrix"];const formats=wanted.filter(x=>supported.includes(x));return formats.length?new C({formats}):null;}catch{return null;}
}
export async function decodeCapture(canvas:HTMLCanvasElement,detector:Detector|null,mode:"all"|"qr"|"barcode"="all"){
 try{const hits=await detector?.detect(canvas);const value=hits?.find(h=>h.rawValue)?.rawValue;if(value)return value;}catch{/* fallback remains available */}
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return null;const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
 if(mode!=="qr"){const bar=decodeCode128Image(pixels.data,pixels.width,pixels.height);if(bar)return bar;}
 if(mode!=="barcode")return jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:"attemptBoth"})?.data??null;
 return null;
}
export default function RecordCodeCapture({onValue,disabled=false,mode="all"}:{onValue:(value:string)=>void|Promise<void>;disabled?:boolean;mode?:"all"|"qr"|"barcode"}){
 const [active,setActive]=useState(false),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),generation=useRef(0),alive=useRef(true),callback=useRef(onValue);callback.current=onValue;
 const stop=()=>{generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop();};},[]);
 useEffect(()=>{if(disabled){stop();setActive(false);setBusy(false);}},[disabled]);
 const finish=async(raw:string,run:number)=>{if(run!==generation.current||!alive.current)return;stop();setActive(false);setBusy(false);setNotice("");await callback.current(raw);};
 async function start(){
  stop();const run=generation.current;setNotice("");setBusy(true);
  if(!navigator.mediaDevices?.getUserMedia){setBusy(false);setNotice("Camera access is unavailable here. Use an image or a keyboard-mode reader.");return;}
  try{const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false});if(!alive.current||run!==generation.current){s.getTracks().forEach(t=>t.stop());return;}stream.current=s;setActive(true);setBusy(false);const el=video.current;if(!el)throw Error("Camera view is unavailable.");el.srcObject=s;await el.play();const detector=await makeDetector(mode),canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Camera image processing unavailable.");
   const tick=async()=>{if(!alive.current||run!==generation.current||!stream.current)return;try{if(el.readyState>=2&&el.videoWidth){const factor=Math.min(1,1400/Math.max(el.videoWidth,el.videoHeight));canvas.width=Math.round(el.videoWidth*factor);canvas.height=Math.round(el.videoHeight*factor);ctx.drawImage(el,0,0,canvas.width,canvas.height);const raw=await decodeCapture(canvas,detector,mode);if(raw){await finish(raw,run);return;}}}catch{if(alive.current&&run===generation.current)setNotice("Keep the code flat, well lit and within the guide.");}if(alive.current&&run===generation.current)setTimeout(tick,240);};void tick();
  }catch(e){if(alive.current&&run===generation.current){stop();setActive(false);setBusy(false);setNotice("Camera could not open. Check permissions, or use an image or manual reader.");}}
 }
 async function image(file?:File){
  if(!file)return;stop();setActive(false);setNotice("");if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type)||file.size>15*1024*1024){setNotice("Choose a PNG, JPEG, WebP or GIF image up to 15 MB.");return;}
  const run=generation.current;setBusy(true);let bitmap:ImageBitmap|undefined;
  try{bitmap=await createImageBitmap(file);if(!alive.current||run!==generation.current)return;const c=document.createElement("canvas"),factor=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));c.width=Math.round(bitmap.width*factor);c.height=Math.round(bitmap.height*factor);c.getContext("2d",{willReadFrequently:true})!.drawImage(bitmap,0,0,c.width,c.height);const raw=await decodeCapture(c,await makeDetector(mode),mode);if(!alive.current||run!==generation.current)return;if(raw)await finish(raw,run);else setNotice("No readable code found. Crop around the code or try a clearer image.");}
  catch{if(alive.current&&run===generation.current)setNotice("This image could not be read.");}finally{bitmap?.close();if(alive.current&&run===generation.current)setBusy(false);}
 }
 return <section style={{display:"grid",gap:8,minWidth:0}}><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button type="button" disabled={disabled||busy||active} onClick={()=>void start()}>{busy?"Opening…":"Use camera"}</button>{(active||busy)&&<button type="button" onClick={()=>{stop();setActive(false);setBusy(false);}}>Stop</button>}<label style={{display:"inline-flex",alignItems:"center",gap:6}}>Scan image<input aria-label="Scan image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={disabled||busy} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";void image(f);}} style={{maxWidth:"100%"}}/></label></div>
 <div style={{display:active?"block":"none",position:"relative",background:"#111",borderRadius:9,overflow:"hidden"}}><video ref={video} muted playsInline style={{display:"block",width:"100%",maxHeight:320,objectFit:"contain"}}/><div aria-hidden="true" style={{position:"absolute",left:"8%",right:"8%",top:"25%",bottom:"25%",border:"1px solid #fff",borderRadius:8,pointerEvents:"none"}}/></div>{active&&<small>Hold the code flat and inside the guide.</small>}{notice&&<small role="status">{notice}</small>}</section>;
}
