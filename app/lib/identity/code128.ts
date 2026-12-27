/** Code 128 symbol run widths (ISO 15417). Includes stop symbol (106). */
const PATTERNS=[
"212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"
].map(s=>[...s].map(Number));
export const CODE128_QUIET=10;
export function code128Symbols(value:string){
 if(!/^\d{2,80}$/.test(value)||value.length%2)throw Error("A numeric barcode needs an even number of digits.");
 const data=value.match(/../g)!.map(Number),start=105;
 const sum=(start+data.reduce((a,n,i)=>a+n*(i+1),0))%103;
 return [start,...data,sum,106];
}
export function code128Bars(value:string){
 const symbols=code128Symbols(value);let x=CODE128_QUIET;const bars:{x:number;width:number}[]=[];
 for(const symbol of symbols)PATTERNS[symbol].forEach((w,i)=>{if(i%2===0)bars.push({x,width:w});x+=w;});
 return {bars,width:x+CODE128_QUIET};
}
/** Decode Code128 subset C from a luminance scanline; only accept a full, checksum-valid
 * symbol sequence with a stop and quiet zones. Use native detection for other symbologies. */
export function decodeCode128Line(luminance:ArrayLike<number>):string|null{
 const n=luminance.length;if(n<100||n>6000)return null;
 let lo=255,hi=0;for(let i=0;i<n;i++){lo=Math.min(lo,luminance[i]);hi=Math.max(hi,luminance[i]);}
 if(hi-lo<48)return null;
 for(const threshold of [lo+(hi-lo)*.5,lo+(hi-lo)*.38,lo+(hi-lo)*.62]){
  let last=luminance[0]<threshold,len=1;const runs:{dark:boolean;len:number}[]=[];
  for(let i=1;i<n;i++){const dark=luminance[i]<threshold;if(dark===last)len++;else{runs.push({dark:last,len});last=dark;len=1;}}runs.push({dark:last,len});
  const match=(start:number,pattern:number[])=>{
   if(start+pattern.length>runs.length)return Infinity;
   let sum=0,expected=0;for(let i=0;i<pattern.length;i++){sum+=runs[start+i].len;expected+=pattern[i];}
   const scale=sum/expected;if(scale<.65)return Infinity;let score=0;
   for(let i=0;i<pattern.length;i++){const diff=Math.abs(runs[start+i].len/scale-pattern[i]);if(diff>1.05)return Infinity;score+=diff;}
   return score;
  };
  for(let j=1;j+18<runs.length;j++){
   if(!runs[j].dark||runs[j-1].dark||match(j,PATTERNS[105])>2.25)continue;
   const unit=runs.slice(j,j+6).reduce((a,r)=>a+r.len,0)/11;if(runs[j-1].len<unit*6)continue;
   let pos=j+6;const words:number[]=[];
   while(pos+6<runs.length&&words.length<=41){
    if(match(pos,PATTERNS[106])<=2.5&&runs[pos+7]&&!runs[pos+7].dark&&runs[pos+7].len>=unit*6){
     if(words.length>1){const check=words.pop()!;if((105+words.reduce((a,v,i)=>a+v*(i+1),0))%103===check&&words.every(x=>x<100))return words.map(x=>String(x).padStart(2,"0")).join("");}break;
    }
    let winner=-1,best=2.25;for(let k=0;k<103;k++){const score=match(pos,PATTERNS[k]);if(score<best){best=score;winner=k;}}if(winner<0)break;words.push(winner);pos+=6;
   }
  }
 }
 return null;
}
export function decodeCode128Image(data:Uint8ClampedArray,width:number,height:number):string|null{
 if(width<100&&height<100)return null;
 // Horizontal and vertical, both directions, with several scanlines. Camera
 // users align the code in the guide. This is a bounded fallback, not a general industrial decoder.
 for(const vertical of [false,true]){const length=vertical?height:width,cross=vertical?width:height;
  for(const f of [.5,.38,.62,.25,.75,.16,.84,.1,.9]){
   const line=new Uint8Array(length),c=Math.min(cross-1,Math.floor(cross*f));
   for(let i=0;i<length;i++){const idx=4*(vertical?i*width+c:c*width+i);line[i]=Math.round(.299*data[idx]+.587*data[idx+1]+.114*data[idx+2]);}
   const a=decodeCode128Line(line);if(a)return a;line.reverse();const b=decodeCode128Line(line);if(b)return b;
  }
 }return null;
}
