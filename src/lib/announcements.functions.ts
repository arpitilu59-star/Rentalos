import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {getAdmin} from "./whatsapp/db";

const schema=z.object({id:z.string().uuid(),audience:z.enum(["both","tenant","landlord"]),destination:z.enum(["message","review","survey","app-update","bookings","bills","meters"]),title:z.string().trim().min(1).max(80),body:z.string().trim().min(1).max(400),preview:z.boolean()});
export const broadcast=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input=>schema.parse(input)).handler(async({data:d,context})=>{
 const db=await getAdmin();
 const {data,error}=await db.rpc("admin_broadcast",{_admin:context.userId,_id:d.id,_audience:d.audience,_title:d.title,_body:d.body,_destination:d.destination,_preview:d.preview});
 if(error)throw new Error(error.message);return Number(data);
});
export const recentNotices=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const db=await getAdmin();
 const {data:me}=await db.from("admin_users").select("role").eq("active",true).eq("user_id",context.userId).in("role",["root_owner","full_admin"]).maybeSingle();
 if(!me)return null;
 const {data,error}=await db.from("admin_notices").select("id,title,audience,destination,created_at,recipients").order("created_at",{ascending:false}).limit(10);
 if(error)throw new Error(error.message);return data??[];
});
