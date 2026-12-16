import React, {useState} from "react";
import {View, Linking} from "react-native";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Text,TextInput} from "@/components/Text";
import {Button,Card,ErrorText} from "@/components/ui";
import {useColors} from "@/theme";
import {supabase} from "@/lib/supabase";
import {WEB} from "@/lib/api";
import {activeLocale} from "@/lib/current-language";

export function StayReview({room}:{room:string}){
 const c=useColors(), client=useQueryClient();
 const [opened,open]=useState(false), [stars,rate]=useState(0),[body,write]=useState(""),[match,setMatch]=useState<boolean|null>(null);
 const save=useMutation({mutationFn:async()=>{
   const {error}=await supabase.rpc("save_stay_review",{_room:room,_stars:stars,_body:body.trim(),_matched:match});
   if(error)throw new Error(error.message);
 },onSuccess(){open(false);client.invalidateQueries({queryKey:["room-feedback",room]})}});
 return <Card style={{gap:10}}>
   <Button kind="ghost" title={opened?"Close review":"Review this room"} onPress={()=>open(!opened)}/>
   {save.isSuccess&&!opened&&<Text style={{color:c.primary}}>Your review is on this room’s page.</Text>}
   {opened&&<>
    <Text style={{color:c.text}}>Rate your stay. A new review replaces your previous one for this room.</Text>
    <View style={{flexDirection:"row",gap:4}}>{[1,2,3,4,5].map(n=><Button key={n} title={n+" ★"} style={{flex:1,paddingHorizontal:0}} {...(stars===n?{}:{kind:"ghost" as const})} onPress={()=>rate(n)}/>)}</View>
    <Text style={{color:c.text}}>Did the room match the listing?</Text>
    <View style={{flexDirection:"row",gap:8}}>{[true,false].map(v=><Button style={{flex:1}} key={String(v)} title={v?"Yes":"No"} {...(match===v?{}:{kind:"ghost" as const})} onPress={()=>setMatch(v)}/>)}</View>
    <TextInput multiline maxLength={1000} value={body} onChangeText={write} placeholder="Your experience. Leave out phone numbers and private details." placeholderTextColor={c.muted} style={{borderWidth:1,borderRadius:12,borderColor:c.border,color:c.text,minHeight:90,padding:10}}/>
    <ErrorText error={save.error}/>
    <Button title="Publish on this room only" disabled={!stars||!body.trim()||match===null||save.isPending} busy={save.isPending} onPress={()=>save.mutate()}/>
   </>}
 </Card>
}
export function RoomFeedback({room}:{room:string}){
 const c=useColors();
 const q=useQuery({queryKey:["room-feedback",room],queryFn:async()=>{
  const {data,error}=await supabase.from("room_reviews").select("id,rating,created_at,body").eq("room_id",room).order("created_at",{ascending:false});
  if(error)throw new Error(error.message);
  return data??[];
 }});
 if(!q.data?.length)return null;
 return <Card style={{gap:8}}><Text style={{color:c.text,fontWeight:"700"}}>Room reviews</Text>
 {q.data.map(r=><View key={r.id}><Text style={{color:c.primary}}>{'★'.repeat(r.rating)}</Text><Text verbatim style={{color:c.text}}>{r.body}</Text><Text style={{color:c.muted}}>{new Date(r.created_at).toLocaleDateString(activeLocale())}</Text></View>)}</Card>
}
type Place={category:string;name:string;metres:number};
export function Nearby({room}:{room:string}){
 const c=useColors();
 const q=useQuery({queryKey:["room-nearby",room],staleTime:3600000,retry:1,queryFn:async({signal})=>{
  const res=await fetch(WEB+"/api/rooms/"+room+"/nearby",{signal});
  if(!res.ok)throw new Error("Distances unavailable");
  return (await res.json()).places as Place[];
 }});
 if(!q.data?.length)return null;
 return <Card style={{gap:6}}><Text style={{color:c.text,fontWeight:"700"}}>Nearby · straight-line distance</Text>
 {q.data.map(p=><Text key={p.category} style={{color:c.text}}>{p.category} · {p.name} · {p.metres>=1000?(p.metres/1000).toFixed(1)+" km":p.metres+" m"}</Text>)}
 <Text style={{color:c.primary}} onPress={()=>Linking.openURL("https://www.openstreetmap.org/copyright")}>© OpenStreetMap contributors</Text></Card>
}
