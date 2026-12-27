import {qrColorError} from "./credential-qr-colors";
export type BarcodeStyle={barcodeForegroundColor?:string;barcodeBackgroundColor?:string;barcodeRotation?:0|90|180|270;barcodeShowText?:boolean};
export const DEFAULT_BARCODE_STYLE={barcodeForegroundColor:"#111827",barcodeBackgroundColor:"#FFFFFF",barcodeRotation:0 as 0|90|180|270,barcodeShowText:false};
export const BARCODE_MIN_WIDTH_MM=60,BARCODE_MIN_HEIGHT_MM=12;
export function validateBarcodeStyle(raw:Record<string,unknown>):BarcodeStyle{
 const fg=raw.barcodeForegroundColor??DEFAULT_BARCODE_STYLE.barcodeForegroundColor,bg=raw.barcodeBackgroundColor??DEFAULT_BARCODE_STYLE.barcodeBackgroundColor;
 if(typeof fg!=="string"||typeof bg!=="string"||qrColorError({qrForegroundColor:fg,qrBackgroundColor:bg}))throw Error("Choose dark barcode bars on a light, high-contrast background.");
 const rotation=raw.barcodeRotation??0;if(![0,90,180,270].includes(rotation as number))throw Error("Choose a supported barcode rotation.");
 const text=raw.barcodeShowText??false;if(typeof text!=="boolean")throw Error("Invalid barcode reference setting.");
 return {...(raw.barcodeForegroundColor!==undefined?{barcodeForegroundColor:fg.toUpperCase()}:{}),...(raw.barcodeBackgroundColor!==undefined?{barcodeBackgroundColor:bg.toUpperCase()}:{}),...(raw.barcodeRotation!==undefined?{barcodeRotation:rotation as 0|90|180|270}:{}),...(raw.barcodeShowText!==undefined?{barcodeShowText:text}:{})};
}
export function barcodeStyle(style:BarcodeStyle={}){try{return {...DEFAULT_BARCODE_STYLE,...validateBarcodeStyle(style as Record<string,unknown>)};}catch{return DEFAULT_BARCODE_STYLE;}}
export function validateBarcodeBounds(w:number,h:number,style:BarcodeStyle){
 const s=barcodeStyle(style),rotated=s.barcodeRotation===90||s.barcodeRotation===270;
 if((rotated?h:w)<BARCODE_MIN_WIDTH_MM||(rotated?w:h)<BARCODE_MIN_HEIGHT_MM+(s.barcodeShowText?3:0))throw Error("Use at least 60 × "+(s.barcodeShowText?15:12)+" mm for a barcode (after rotation).");
}

export type CardBarcodeSettings=BarcodeStyle&{showBarcode?:boolean;barcodeSide?:"front"|"back";barcodeWidthMm?:number;barcodeHeightMm?:number;orientation?:string;sides?:string;showQrCode?:boolean;qrPosition?:string;showSignature?:boolean;};
export function cardBarcodeError(d:CardBarcodeSettings){
 if(!d.showBarcode)return "";
 try{validateBarcodeStyle(d as Record<string,unknown>);const side=d.barcodeSide??"back",width=d.barcodeWidthMm??66,height=d.barcodeHeightMm??13;
 if(!["front","back"].includes(side)||!Number.isFinite(width)||!Number.isFinite(height)||width<60||width>78||height<(d.barcodeShowText?15:12)||height>18)throw Error("Choose a barcode 60–78 mm long and 12–18 mm high (15 mm with reference).");
 if(side==="back"&&d.sides!=="front_and_back")throw Error("Enable both card sides or move the barcode to the front.");
 const rotate=d.barcodeRotation===90||d.barcodeRotation===270;
 if(d.orientation==="portrait"&&side==="front")throw Error("Use the back for a portrait-card barcode.");
 if(d.orientation==="portrait"&&!rotate||d.orientation!=="portrait"&&rotate)throw Error("Use horizontal barcodes on landscape cards and vertical barcodes on portrait cards.");
 // Separate barcode and QR to protect both quiet zones.
 if(d.showQrCode!==false&&((d.qrPosition??"front_right").startsWith("back_")?"back":"front")===side)throw Error("Place the QR code and barcode on opposite sides, or hide the QR code.");
 if(side==="front"&&d.showSignature)throw Error("Use the back for the barcode or hide the front signature.");
 return "";
 }catch(e){return e instanceof Error?e.message:"Invalid barcode layout.";}
}
