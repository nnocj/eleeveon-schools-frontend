const fs=require("fs"),path=require("path"),ts=require("typescript"),React=require("react"),{renderToStaticMarkup}=require("react-dom/server");
for(const ext of [".ts",".tsx"])require.extensions[ext]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const app=path.resolve(process.argv[2]||"latest/frontend")+"/app";
const {ACADEMIC_KINDS}=require(app+"/lib/academic-templates/academic-design.ts"),{academicPreset}=require(app+"/lib/academic-templates/academic-presets.ts"),{sampleAcademicData}=require(app+"/lib/academic-templates/academic-data.ts"),{planAcademicPages}=require(app+"/lib/academic-templates/academic-pages.ts"),Paper=require(app+"/components/templates/AcademicPaper.tsx").default;
for(const kind of ACADEMIC_KINDS){
 const design=academicPreset(kind),data=sampleAcademicData(kind);
 for(const k of Object.keys(data.images||{})){const p=data.images[k];if(p?.startsWith("/"))data.images[k]="data:image/"+(p.endsWith(".jpg")?"jpeg":"png")+";base64,"+fs.readFileSync(path.resolve(app,"../public")+p).toString("base64");}
 const pages=planAcademicPages(design,data);
 const html=pages.map(page=>renderToStaticMarkup(React.createElement(Paper,{design,data,page}))).join("");
 fs.writeFileSync(path.join(__dirname,kind.toLowerCase().replaceAll(" ","-")+".html"),'<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#ddd}*{box-sizing:border-box}</style></head><body>'+html+'</body></html>');
 console.log(kind,pages.length,"page(s)");
}
