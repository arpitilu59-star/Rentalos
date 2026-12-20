import { getAdmin } from "./whatsapp/db";

type Profile = {user_id: string; gender: string | null};
type Stay = {tenant_user_id:string; room_id:string; rooms: {
  occupant_type:string|null; is_public:boolean; myr_available:boolean; capacity:number; occupied_count:number;
}};
export function allowsRoommate(occupancy:string|null, gender:string|null) {
  if (occupancy==="boys") return gender==="male";
  if (occupancy==="girls") return gender==="female";
  return occupancy==="anyone";
}
function open(stay:Stay) {
  return stay.rooms.is_public && stay.rooms.myr_available && stay.rooms.occupied_count < stay.rooms.capacity;
}
// Keep room addresses and unshared room IDs private. Do not infer gender from a name.
export async function eligibleRoommates<T extends Profile>(me:Profile,candidates:T[]) {
  if(!candidates.length)return [];
  const db=await getAdmin();
  const ids=[me.user_id,...candidates.map(x=>x.user_id)];
  const [current,threads]=await Promise.all([
    db.from("tenants").select("tenant_user_id,room_id,rooms!inner(occupant_type,is_public,myr_available,capacity,occupied_count)")
      .in("tenant_user_id",ids).eq("active",true),
    db.from("roommate_threads").select("id,requester_id,recipient_id,status,shared_room_id,shared_by")
      .or("requester_id.eq."+me.user_id+",recipient_id.eq."+me.user_id)
  ]);
  if(current.error||threads.error)throw new Error("Could not check current room availability.");
  const stays=(current.data??[]) as unknown as Stay[];
  const own=stays.filter(t=>t.tenant_user_id===me.user_id);
  return candidates.flatMap(c=>{
    const other=stays.filter(t=>t.tenant_user_id===c.user_id);
    const thread=threads.data?.find(t=>t.requester_id===c.user_id || t.recipient_id===c.user_id);
    if(thread?.status==="blocked" || own.some(a=>other.some(b=>a.room_id===b.room_id)))return [];
    const suitable=(rows:Stay[],p:Profile)=>rows.filter(s=>open(s)&&allowsRoommate(s.rooms.occupant_type,p.gender));
    const mine=suitable(own,c), theirs=suitable(other,me);
    if((own.length&&!mine.length)||(other.length&&!theirs.length))return [];
    const active=thread?.status==="active";
    const invited=active && thread?.shared_by===c.user_id && theirs.some(s=>s.room_id===thread.shared_room_id);
    return [{...c, can_invite:active && mine.length===1 && !thread?.shared_room_id,
      invitation_sent:active && thread?.shared_by===me.user_id, invited_room_id:invited ? String(thread.shared_room_id) : null}];
  });
}
export async function inviteRoommate(me:string,other:string){
  const db=await getAdmin();
  const {data:profiles,error}=await db.from("myr_user_profiles").select("user_id,gender").in("user_id",[me,other]).eq("looking_for_roommate",true);
  const mine=profiles?.find(p=>p.user_id===me), peer=profiles?.find(p=>p.user_id===other);
  if(error||!mine||!peer||me===other||!(await eligibleRoommates(mine,[peer]))[0]?.can_invite)
    throw new Error("Check the chat, availability and room rules first.");
  const result=await db.rpc("share_room_with_match",{_me:me,_peer:other});
  if(result.error || !result.data) throw new Error("Room unavailable. Refresh your matches.");
  return {sent:true};
}
