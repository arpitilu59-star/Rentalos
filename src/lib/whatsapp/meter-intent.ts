import {normalize} from "./partner-intents";
import {normalizedRoom,roomInMessage} from "./partner-operations";
export function meterIntent(text:string){
 const s=normalize(text);
 if(/\b(?:not|dont|don t|nahi|nahin|mat|galat|wrong|if|agar|unless|never|cancel)\b|नहीं|गलत|मत\s|अगर/.test(s))return null;
 const photo=/photo|image|tasv|tasw|pic\b|फोटो|तस्वीर/.test(s);
 const reading=/meter|reading|मीटर|रीडिंग/.test(s);
 if(photo&&reading)return "photo";
 const bill=/\bbill\b|बिल/.test(s)&&/\b(?:bana\w*|bna\w*|prepare|create|make|generate)\b|बना/.test(s);
 const approve=/\b(?:sahi|shi|sah[iy]|correct|approve|approved|theek|thik|right|verified|ok)\b|सही|ठीक|स्वीकार/.test(s);
 if(bill&&approve)return "review";
 return null;
}
export function matchReading<T extends {room:string;room_id:string}>(rows:T[],text:string){
 const room=roomInMessage(text);
 const hits=room?rows.filter(r=>normalizedRoom(r.room)===normalizedRoom(room)):rows;
 return hits.length===1?hits[0]:null;
}
