/** In-process test double: no network or real credentials. */
export class BadRequestException extends Error{status=400;}
export class NotFoundException extends Error{status=404;}
export class ServiceUnavailableException extends Error{status=503;}
export const state={bucket:null,objects:new Map(),calls:[],failUpload:false,failRemove:false};
export function reset(){state.bucket=null;state.objects.clear();state.calls.length=0;state.failUpload=false;state.failRemove=false;}
const error={message:"missing"};
export function createClient(){
 return {storage:{
  async getBucket(name){state.calls.push(["getBucket",name]);return state.bucket?{data:state.bucket,error:null}:{data:null,error};},
  async createBucket(name,options){state.calls.push(["createBucket",name,options]);state.bucket={name,...options};return {data:state.bucket,error:null};},
  from(name){return {
   async info(path){state.calls.push(["info",name,path]);const b=state.objects.get(path);return b?{data:{size:b.length},error:null}:{data:null,error};},
   async upload(path,bytes,opts){state.calls.push(["upload",name,path,opts]);if(state.failUpload||state.objects.has(path))return {error};state.objects.set(path,Buffer.from(bytes));return {error:null};},
   async createSignedUrl(path,ttl,options){state.calls.push(["sign",name,path,ttl,options]);return state.objects.has(path)?{data:{signedUrl:"https://storage.example.test/signed"},error:null}:{data:null,error};},
   async remove(paths){state.calls.push(["remove",name,paths]);if(state.failRemove)return {error};paths.forEach(p=>state.objects.delete(p));return {error:null};}
  };}
 }};
}
