// Read-only PostgREST contract check using only a public key.
// Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY before running.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";

const env=process.env;
const api=createClient(env.VITE_SUPABASE_URL || env.EXPO_PUBLIC_SUPABASE_URL,
  env.VITE_SUPABASE_PUBLISHABLE_KEY || env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}});
const selections=[
  ["src/routes/index.tsx","created_at",60],
  ["src/routes/myr/browse.tsx","created_at",24],
  ["mobile/src/lib/public-rooms.ts","rent_amount",20],
  ["src/lib/whatsapp/conversation.server.ts","rent_amount",40],
];
for (const [file,sort,limit] of selections){
  const code=readFileSync(new URL("../"+file,import.meta.url),"utf8");
  const cols=code.match(/"(id,[^"\n]+properties!inner\(name,city,myr_city,property_type\))"/)?.[1]
    ?? code.match(/"(id, [^"\n]+occupied_count[^"\n]+properties!inner\([^"\n]+\))"/)?.[1];
  assert(cols,"Missing room projection for "+file);
  const search=async(text,kind="")=>{
    const {data,error}=await api.rpc("rentalos_search_rooms",{_q:text,_city:"",_type:kind},{count:"exact"})
      .select(cols).eq("is_public",true).eq("myr_available",true)
      .order(sort,{ascending:sort==="rent_amount"}).order("id").range(0,limit-1);
    assert(!error,file+" "+error?.code+" "+error?.message);
    assert(data.every(room=>room.properties && room.properties.is_public_listing!==false && room.capacity>room.occupied_count));
    return data.map(room=>room.id);
  };
  const [normal,hindi,invalid]=await Promise.all([search("Jaipur"),search("जयपुर"),search("Jaipur","invalid-type")]);
  assert.deepEqual(normal,hindi);
  assert.equal(invalid.length,0);
  console.log(file,"OK",normal.length);
}
