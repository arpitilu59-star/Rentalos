import {createClient} from "@supabase/supabase-js";
const categories: Record<string,string>={bank:"Bank",atm:"ATM",hospital:"Hospital",clinic:"Clinic",pharmacy:"Pharmacy",school:"School",bus_station:"Bus station",bus_stop:"Bus stop"};
export type Place={name:string;category:string;metres:number};
type Point={lat:number;lon:number};
type Osm={center?:Point;lat?:number;lon?:number;tags?:Record<string,string>};
const radians=(x:number)=>x*Math.PI/180;
export function nearest(at:Point,items:Osm[]){
 const result=new Map<string,Place>();
 for(const row of items){
  const t=row.tags??{}, kind=t.amenity??t.highway;
  const category=Object.hasOwn(categories,kind)?categories[kind]:null;
  const {lat,lon}=row.center??row;
  if(!category||lat==null||lon==null||!Number.isFinite(lat)||!Number.isFinite(lon))continue;
  const a=Math.sin(radians(lat-at.lat)/2)**2+Math.cos(radians(at.lat))*Math.cos(radians(lat))*Math.sin(radians(lon-at.lon)/2)**2;
  const metres=Math.round(12742000*Math.asin(Math.sqrt(Math.min(1,a))));
  if(metres>5000||metres>=(result.get(kind)?.metres??Infinity))continue;
  result.set(kind,{name:(t.name||t["name:en"]||t.operator||"").slice(0,100),category,metres});
 }
 return [...result.values()].sort((a,b)=>a.metres-b.metres);
}
const cache=new Map<string,{until:number;value:Promise<Place[]>}>();
async function find(lat:number,lon:number){
 const point=lat.toFixed(4)+","+lon.toFixed(4);
 const query='[out:json][timeout:8];(nwr(around:5000,'+point+')["amenity"~"^(bank|atm|clinic|hospital|pharmacy|school|bus_station)$"];node(around:5000,'+point+')["highway"="bus_stop"];);out center;';
 const res=await fetch("https://overpass.openstreetmap.fr/api/interpreter?data="+encodeURIComponent(query),{signal:AbortSignal.timeout(11000),headers:{"User-Agent":"RentalOS/1.0 (+https://www.rentalos.in/contact)","Accept":"application/json"}});
 if(!res.ok)throw new Error("Map data unavailable");
 const data=await res.json();
 if(!Array.isArray(data.elements)||data.remark)throw new Error("Incomplete map data");
 return nearest({lat,lon},data.elements);
}
export async function nearby(id:string){
 const db=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.from("rooms").select("properties!inner(latitude,longitude,myr_lat,myr_lng)").eq("id",id).eq("is_public",true).maybeSingle();
 if(error||!data)return Response.json({places:[]},{status:error?503:404});
 const p=Array.isArray(data.properties)?data.properties[0]:data.properties;
 const hasPin=p?.myr_lat!=null&&p?.myr_lng!=null;
 const lat=hasPin?p.myr_lat:p?.latitude,lon=hasPin?p.myr_lng:p?.longitude;
 if(lat==null||lon==null||!Number.isFinite(+lat)||!Number.isFinite(+lon)||Math.abs(+lat)>90||Math.abs(+lon)>180||(!+lat&&!+lon))return Response.json({places:[],reason:"no-pin"});
 const k=Number(lat).toFixed(4)+","+Number(lon).toFixed(4);
 let item=cache.get(k);
 if(!item||item.until<Date.now()){
  if(cache.size>=250)cache.delete(cache.keys().next().value!);
  item={until:Date.now()+86400000,value:find(+lat,+lon)};
  cache.set(k,item);
 }
 try{
  return Response.json({places:await item.value},{headers:{"Cache-Control":"public, max-age=1800, s-maxage=21600, stale-while-revalidate=86400"}});
 }catch{
  item.until=Math.min(item.until,Date.now()+60000);
  return Response.json({places:[],reason:"map-unavailable"},{status:503});
 }
}
