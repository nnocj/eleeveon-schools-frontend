const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const frontend=process.argv[2]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-frontend');
const backend=process.argv[3]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-backend');
const ts=require(require.resolve('typescript',{paths:[frontend,__dirname]}));
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const f=frontend+'/app/lib',b=backend+'/src',m=require(f+'/identity/record-barcode.ts'),c=require(f+'/identity/code128.ts'),d=require(f+'/identity/barcode-design.ts'),be=require(b+'/identity/record-barcode.ts');
const uid='b14d133a-8cd1-4ca6-9200-262b0fff5373';
assert.equal(c.code128Symbols('123456').at(-2),(105+12+2*34+3*56)%103);
for(const kind of Object.keys(m.recordKinds)){
 const value=m.recordBarcode(kind,uid);assert.equal(value.length,42);assert.deepEqual(m.parseRecordBarcode(value),{kind,id:uid});assert.equal(be.recordBarcode(kind,uid),value);
 const {bars,width}=c.code128Bars(value);for(const factor of [2,3,4]){const pixels=new Uint8Array(width*factor+40).fill(246);for(const bar of bars)pixels.fill(20,20+bar.x*factor,20+(bar.x+bar.width)*factor);assert.equal(c.decodeCode128Line(pixels),value);const rgba=new Uint8ClampedArray(pixels.length*4*32);for(let y=0;y<32;y++)for(let x=0;x<pixels.length;x++)rgba.set([pixels[x],pixels[x],pixels[x],255],4*(y*pixels.length+x));assert.equal(c.decodeCode128Image(rgba,pixels.length,32),value);}
}
assert.equal(m.parseRecordBarcode('11'+'9'.repeat(40)),null);assert.equal(m.scanInput('https://evil.example/verify/'+uid+'.'+'f'.repeat(64)),null);
assert.equal(m.scanInput('https://schools.eleeveon.com/verify/'+uid+'.'+'f'.repeat(64)).id,uid);
assert.equal(m.recordBarcode('student','not-a-uuid'),'');assert.equal(m.parseRecordBarcode(m.BARCODE_PREVIEW).kind,'preview');
assert.throws(()=>d.validateBarcodeStyle({barcodeForegroundColor:'#CCCCCC',barcodeBackgroundColor:'#DDDDDD'}));assert.throws(()=>d.validateBarcodeBounds(45,12,{}));d.validateBarcodeBounds(14,70,{barcodeRotation:90});
assert(d.cardBarcodeError({showBarcode:true,sides:'front_and_back',qrPosition:'back_left',barcodeSide:'back'}));
assert.equal(d.cardBarcodeError({showBarcode:true,sides:'front_and_back',qrPosition:'front_left',barcodeSide:'back'}),'');
const cp=require(f+'/certificates/certificate-presets.ts'),cv=require(f+'/certificates/certificate-design.ts'),bcv=require(b+'/certificates/certificate-design.ts');
const cert=cp.certificatePreset('Achievement');const base={id:'barcode-layer',text:'',field:'Certificate barcode',x:5,y:80,w:30,h:8,size:10,color:'#111111',bold:false,kind:'text',barcodeForegroundColor:'#123456',barcodeBackgroundColor:'#FFFFDD',barcodeRotation:0};
const design={...cert,elements:[...cert.elements,base]};assert.deepEqual(cv.validateCertificateDesign(design),bcv.validateCertificateDesign(design));
const ap=require(f+'/academic-templates/academic-presets.ts'),av=require(f+'/academic-templates/academic-design.ts'),bav=require(b+'/academic-templates/academic-design.ts');
let ar=ap.academicPreset('Student report');ar={...ar,elements:[...ar.elements,{...base,field:'Student barcode',w:35,h:6}]};assert.deepEqual(av.validateAcademicDesign(ar),bav.validateAcademicDesign(ar));
const ep=require(f+'/documents/exam-publication-presets.ts'),ev=require(f+'/documents/exam-publication-design.ts'),bev=require(b+'/sync/documents/exam-publication-design.ts');
let exam=ep.examPreset('bece');exam={...exam,elements:[...exam.elements,{...base,field:'Document barcode',w:40,h:8}]};assert.deepEqual(ev.validateExamDesign(exam),bev.validateExamDesign(exam));
const ql=require(f+'/documents/question-layout.ts'),bql=require(b+'/sync/documents/question-layout.ts');assert.deepEqual(ql.validateAnswerSheet({...ql.DEFAULT_ANSWER_SHEET,showStudentBarcode:true,showDocumentBarcode:true}),bql.validateAnswerSheet({...ql.DEFAULT_ANSWER_SHEET,showStudentBarcode:true,showDocumentBarcode:true}));
console.log('Record code round-trip, Code 128 checksum and scanline decoding, preview isolation, contrast, minimum sizes, validator parity and answer sheet settings passed.');
