import {gunzipSync} from "node:zlib";
import {decode} from "jpeg-js";
import createModule from "tesseract.js-core/tesseract-core-lstm.wasm.js";
import language from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url&inline";

let core:Promise<any>|undefined;
function init(){
 return createModule().then(t=>{
  const encoded=language.split(";base64,")[1];
  if(!encoded)throw new Error("Missing OCR model");
  t.FS.writeFile("/eng.traineddata",gunzipSync(Buffer.from(encoded,"base64")));
  return t;
 });
}
export function matchesReading(text:string,confidence:number,reading:number){
 if(!Number.isFinite(confidence)||confidence<70)return false;
 // A serial number or second value in frame makes a submission ambiguous.
 const tokens=text.trim().split(/\s+/).filter(Boolean);
 return tokens.length===1 && /^\d{1,8}(?:\.\d{1,2})?$/.test(tokens[0]) && Number(tokens[0])===reading;
}
export async function checkMeterPhoto(jpg:Buffer,reading:number){
 if(jpg[0]!==255 || jpg[1]!==216 || jpg.length>3500000)return false;
 let img;
 try{img=decode(jpg,{useTArray:true,formatAsRGBA:false,maxResolutionInMP:18,maxMemoryUsageInMB:240,tolerantDecoding:false})}catch{return false}
 if(img.width<130||img.height<40)return false;
 // Bound the working image. Only luminance goes into the in-process OCR engine.
 const step=Math.max(1,Math.ceil(Math.max(img.width,img.height)/1600));
 const w=Math.floor(img.width/step),h=Math.floor(img.height/step);
 const grey=new Uint8Array(w*h);
 let low=255,high=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*img.width+x)*step*3,v=(img.data[i]*77+img.data[i+1]*150+img.data[i+2]*29)>>8;
  grey[y*w+x]=v;low=Math.min(low,v);high=Math.max(high,v);
 }
 if(high-low<45)return false;
 const t=await (core??=init().catch(e=>{core=undefined;throw e}));
 const api=new t.TessBaseAPI(),ptr=t._malloc(grey.length);
 try{
  if(api.Init("/","eng",1)!==0)throw new Error("Missing meter language");
  api.SetVariable("tessedit_char_whitelist","0123456789.");
  api.SetPageSegMode(6);
  t.HEAPU8.set(grey,ptr);
  api.SetImage(ptr,w,h,1,w);
  api.SetSourceResolution(200);
  const text=api.GetUTF8Text();
  return matchesReading(text,api.MeanTextConf(),reading);
 }finally{
  api.End();t.destroy(api);t._free(ptr);
 }
}
