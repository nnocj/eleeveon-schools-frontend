/** Minimal bounded OOXML archive reader. It never extracts files to disk,
 * resolves URLs, or interprets executable content. Only stored and raw
 * deflate entries in a normal, single-disk ZIP are supported. */
export const MAX_IMPORT_FILE_BYTES=5*1024*1024;
const MAX_EXPANDED=16*1024*1024,MAX_ENTRY=4*1024*1024,MAX_ENTRIES=512;
type ZipEntry={name:string;method:number;flags:number;size:number;packed:number;crc:number;offset:number};
const decoder=new TextDecoder("utf-8",{fatal:true});
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(data:Uint8Array){let c=0xffffffff;for(const v of data)c=crcTable[(c^v)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
const checkName=(s:string)=>{if(!s||s.startsWith("/")||s.includes("\\")||s.includes("\0")||s.includes(":")||s.split("/").some((p,i,a)=>p===".."||p==="."||(!p&&i<a.length-1)))throw Error("Unsafe Office archive entry.");return s;};
export function openOfficeArchive(buffer:ArrayBuffer){
 const bytes=new Uint8Array(buffer),view=new DataView(buffer);
 if(bytes.length<22||bytes.length>MAX_IMPORT_FILE_BYTES)throw Error("Choose a valid Office file up to 5 MB.");
 const fits=(at:number,n:number,limit=bytes.length)=>Number.isSafeInteger(at)&&Number.isSafeInteger(n)&&at>=0&&n>=0&&at+n<=limit;
 const u16=(at:number)=>view.getUint16(at,true),u32=(at:number)=>view.getUint32(at,true);
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
 if(end<0||u16(end+4)!==0||u16(end+6)!==0||u16(end+8)!==u16(end+10))throw Error("Unsupported or damaged Office archive.");
 const count=u16(end+10),directorySize=u32(end+12),directory=u32(end+16);
 if(!count||count>MAX_ENTRIES||!fits(directory,directorySize,end)||directory+directorySize!==end)throw Error("Office archive exceeds supported ZIP limits.");
 const entries=new Map<string,ZipEntry>();let pos=directory,total=0;
 for(let i=0;i<count;i++){
  if(!fits(pos,46,end)||u32(pos)!==0x02014b50)throw Error("Damaged Office archive directory.");
  const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),packed=u32(pos+20),size=u32(pos+24),nl=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),disk=u16(pos+34),offset=u32(pos+42);
  if(!fits(pos,46+nl+extra+comment,end)||disk||flags&0x2041||![0,8].includes(method)||size>MAX_ENTRY||packed>MAX_IMPORT_FILE_BYTES||!fits(offset,30,directory))throw Error("Unsupported, encrypted, or oversized Office archive entry.");
  total+=size;if(total>MAX_EXPANDED)throw Error("Office archive expands beyond the 16 MB safety limit.");
  const name=checkName(decoder.decode(bytes.subarray(pos+46,pos+46+nl)));
  if(entries.has(name))throw Error("Duplicate Office archive entry.");
  entries.set(name,{name,flags,method,crc,packed,size,offset});pos+=46+nl+extra+comment;
 }
 if(pos!==end)throw Error("Damaged Office archive directory size.");
 async function read(name:string):Promise<Uint8Array>{
  const e=entries.get(name);if(!e)throw Error("Missing Office component: "+name);
  const p=e.offset;
  if(u32(p)!==0x04034b50||u16(p+6)!==e.flags||u16(p+8)!==e.method)throw Error("Damaged Office archive local header.");
  const nl=u16(p+26),extra=u16(p+28),at=p+30+nl+extra;
  if(!fits(p,30+nl+extra,directory)||!fits(at,e.packed,directory)||decoder.decode(bytes.subarray(p+30,p+30+nl))!==e.name)throw Error("Damaged Office archive entry bounds.");
  if(!(e.flags&8)&&(u32(p+14)!==e.crc||u32(p+18)!==e.packed||u32(p+22)!==e.size))throw Error("Office archive size or checksum mismatch.");
  let data:Uint8Array;
  if(e.method===0){if(e.packed!==e.size)throw Error("Stored Office archive size mismatch.");data=bytes.slice(at,at+e.packed);}
  else{
   if(typeof DecompressionStream==="undefined")throw Error("This browser cannot open compressed Office files offline. Use CSV or TXT, or update the browser.");
   let stream:DecompressionStream;
   try{stream=new DecompressionStream("deflate-raw" as CompressionFormat);}catch{throw Error("This browser cannot open compressed Office files offline. Use CSV or TXT, or update the browser.");}
   const compressed=bytes.slice(at,at+e.packed);
   const reader=new Blob([compressed.buffer as ArrayBuffer]).stream().pipeThrough(stream).getReader();
   data=new Uint8Array(e.size);let written=0;
   try{while(true){const part=await reader.read();if(part.done)break;if(written+part.value.byteLength>e.size){await reader.cancel();throw Error("Office archive decompressed beyond its declared limit.");}data.set(part.value,written);written+=part.value.byteLength;}if(written!==e.size)throw Error("Office archive expanded size mismatch.");}finally{reader.releaseLock();}
  }
  if(crc32(data)!==e.crc)throw Error("Office archive checksum mismatch.");
  return data;
 }
 return {has:(name:string)=>entries.has(name),names:[...entries.keys()],read,async text(name:string){return decoder.decode(await read(name));}};
}
export type OfficeArchive=ReturnType<typeof openOfficeArchive>;
