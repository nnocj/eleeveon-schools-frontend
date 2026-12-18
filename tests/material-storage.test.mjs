import test,{beforeEach} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {randomUUID,createHash} from "node:crypto";
import {state,reset} from "./fixtures/material-storage-mock.mjs";
const mock=new URL("./fixtures/material-storage-mock.mjs",import.meta.url).href;
registerHooks({resolve(specifier,context,nextResolve){
 if(context.parentURL?.endsWith("/material-storage.ts")&&["@nestjs/common","@supabase/supabase-js"].includes(specifier))return {url:mock,shortCircuit:true};
 return nextResolve(specifier,context);
}});
process.env.SUPABASE_URL="https://example.test";
process.env.SUPABASE_SECRET_KEY="mock-test-value";
const {uploadMaterialBytes,materialDownloadUrl,removeMaterialBytes}=await import("../backend/src/sync/documents/material-storage.ts");
const bytes=Buffer.from("%PDF-1.7\nTest file");
const record={id:randomUUID(),accountId:"account",schoolId:"school",branchId:"branch"};
const a={id:randomUUID(),name:"Ga worksheet.pdf",mimeType:"application/pdf",sizeBytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
beforeEach(reset);
test("private bucket auto-creation, upload retry without duplication, signed download and removal",async()=>{
 await uploadMaterialBytes(record,a,{buffer:bytes});
 assert.equal(state.bucket.public,false);assert.deepEqual(state.bucket.allowedMimeTypes,["application/octet-stream"]);
 assert.equal(state.bucket.fileSizeLimit,8*1024*1024);assert.equal(state.objects.size,1);
 await uploadMaterialBytes(record,a,{buffer:bytes});assert.equal(state.calls.filter(c=>c[0]==="upload").length,1);
 assert.equal(await materialDownloadUrl(record,a),"https://storage.example.test/signed");
 const sign=state.calls.find(c=>c[0]==="sign");assert.equal(sign[3],90);assert.deepEqual(sign[4],{download:a.name});
 await removeMaterialBytes(record,a);assert.equal(state.objects.size,0);
 await assert.rejects(materialDownloadUrl(record,a),e=>e.status===404);
});
test("public bucket is refused and tampered file bytes never reach object storage",async()=>{
 state.bucket={public:true};
 await assert.rejects(uploadMaterialBytes(record,a,{buffer:bytes}),e=>e.status===503);assert.equal(state.objects.size,0);
 await assert.rejects(materialDownloadUrl(record,a),e=>e.status===503);
 reset();
 const forged=Buffer.from(bytes);forged[forged.length-1]=255;
 await assert.rejects(uploadMaterialBytes(record,a,{buffer:forged}),e=>e.status===400);assert.equal(state.calls.length,0);
 await assert.rejects(uploadMaterialBytes(record,a,{buffer:Buffer.from("%PDF-1")}),e=>e.status===400);assert.equal(state.calls.length,0);
});
test("failed storage upload remains retryable and only the specific document's file is removed",async()=>{
 state.failUpload=true;await assert.rejects(uploadMaterialBytes(record,a,{buffer:bytes}),e=>e.status===503);assert.equal(state.objects.size,0);
 state.failUpload=false;await uploadMaterialBytes(record,a,{buffer:bytes});const copy={...record,id:randomUUID()};
 await uploadMaterialBytes(copy,a,{buffer:bytes});assert.equal(state.objects.size,2);
 state.failRemove=true;await assert.rejects(removeMaterialBytes(record,a),e=>e.status===503);assert.equal(state.objects.size,2);
 state.failRemove=false;await removeMaterialBytes(record,a);assert.equal(state.objects.size,1);assert.equal(await materialDownloadUrl(copy,a),"https://storage.example.test/signed");
});
