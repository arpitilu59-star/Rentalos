import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/Text";
import { Choice, Field } from "@/lib/ui2";
import { fieldsFor, PROPERTY_TYPES, propertyName, type ListingDetails } from "@/lib/property-types";
import { useColors } from "@/theme";

export function PropertyFields({ type, details, change, shared=false }: {
  type: string; details: ListingDetails; change: (type:string, values:ListingDetails)=>void; shared?:boolean;
}) {
  const c = useColors();
  const [open,setOpen] = useState(false);
  return <View style={{gap:10}}>
    <Text style={{color:c.text,fontWeight:"600",fontSize:13}}>Property type<Text style={{color:c.danger}}> *</Text></Text>
    <View style={{borderWidth:1,borderColor:open?c.primary:c.border,backgroundColor:c.card,borderRadius:14,overflow:"hidden"}}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)}
        style={{flexDirection:"row",alignItems:"center",padding:14}}>
        <Text style={{flex:1,color:type?c.text:c.muted,fontSize:16,fontWeight:"600"}}>{propertyName(type)||"Select property type"}</Text>
        <Text style={{color:c.primary}}>{open?"▴":"▾"}</Text>
      </Pressable>
      {open && PROPERTY_TYPES.map(key=><Pressable key={key} accessibilityRole="radio" accessibilityState={{checked:type===key}}
        onPress={()=>{if (key!==type) change(key,{});setOpen(false)}}
        style={{padding:14,borderTopColor:c.border,borderTopWidth:1,backgroundColor:type===key?c.primary:c.card}}>
        <Text style={{color:type===key?c.onPrimary:c.text}}>{propertyName(key)}</Text>
      </Pressable>)}
    </View>
    {shared && <Text style={{color:c.muted,fontSize:12}}>Applies to all units in this property.</Text>}
    {fieldsFor(type).map(({key,label,options})=>{
      const onChange=(value:string|null)=>change(type,{...details,[key]:value??""});
      return options ? <Choice key={key} label={label} required value={details[key]??null} options={options.map(v=>[v,v])} onChange={onChange}/>
        : <Field key={key} label={label} required value={details[key]??""} keyboard="numeric" maxLength={12} onChange={onChange}/>;
    })}
  </View>;
}
