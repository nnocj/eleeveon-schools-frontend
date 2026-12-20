import {registerHooks} from "node:module";
import {existsSync} from "node:fs";
registerHooks({resolve(specifier,context,next){
 try{return next(specifier,context);}catch(error){
  if(specifier.startsWith(".")&&context.parentURL?.endsWith(".ts")){
   const url=new URL(specifier+".ts",context.parentURL);
   if(existsSync(url))return next(url.href,context);
  }
  throw error;
 }
}});
