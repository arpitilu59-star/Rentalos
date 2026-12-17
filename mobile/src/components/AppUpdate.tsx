import React,{useEffect,useState,useRef,useCallback} from "react";
import {ActivityIndicator,AppState,Modal,Platform,View,Linking,Text,ScrollView,Alert} from "react-native";
import {requireOptionalNativeModule} from "expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {Button} from "@/components/ui";
import {useColors} from "@/theme";
import {useT} from "@/lib/i18n";
import {subscribeToUpdates,manualUpdate,releaseFor,type Release} from "@/lib/release";

const bridge=requireOptionalNativeModule<{
 packageName:string;versionName:string;versionCode:number;
 addListener:(key:"progress",listener:(e:{percent:number})=>void)=>{remove:()=>void};
 download:(code:number,sha:string,size:number)=>Promise<boolean>;
 install:(code:number,sha:string)=>Promise<void>; settings:()=>Promise<void>;
 canInstall:()=>Promise<boolean>; clean:()=>Promise<void>;
}>("RentalUpdater");
const lastKey="rentalos.update.later";
const web="https://www.rentalos.in";
export function UpdateButton(){
 const t=useT();
 if(Platform.OS!=="android"||!bridge)return null;
 return <Button kind="ghost" title={t("Check for updates")+" · "+bridge.versionName} onPress={manualUpdate}/>;
}
type Stage="idle"|"checking"|"current"|"available"|"loading"|"install"|"permission"|"failed";
export function AppUpdate(){
 const c=useColors();const t=useT();

 const [version,setVersion]=useState<Release|null>(null);
 const [stage,setStage]=useState<Stage>("idle");
 const [progress,setProgress]=useState(0);
 const last=useRef(0),seq=useRef(0),visible=useRef(false);
 const manual=useCallback(async(user:boolean)=>{
   if(!bridge||Platform.OS!=="android"||(!user&&(visible.current||Date.now()-last.current<15*60000)))return;
   const request=++seq.current;
   last.current=Date.now();
   if(user){visible.current=true;setStage("checking")}
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),12000);
   try{
    const response=await fetch(web+"/android-releases.json?build="+bridge.versionCode+"&check="+Math.floor(Date.now()/60000),{signal:controller.signal,headers:{"Cache-Control":"no-cache"}});
    if(!response.ok)throw new Error();
    const next=releaseFor(await response.json(),bridge.packageName,bridge.versionCode);
    const muted=await AsyncStorage.getItem(lastKey).catch(()=>null);
    if(request!==seq.current)return;
    if(!next){if(user)setStage("current");return;}
    if(!user&&(AppState.currentState!=="active"|| (muted?.startsWith(next.code+":")&&Number(muted.split(":")[1])>Date.now())))return;
    setVersion(next);visible.current=true;setStage("available")
   }catch{if(user&&request===seq.current)setStage("failed")}finally{clearTimeout(timeout)}
 },[]);
 useEffect(()=>{
  if(!bridge||Platform.OS!=="android")return;
  const native=bridge;
  void native.clean().catch(()=>undefined);
  const timer=setTimeout(()=>void manual(false),4200);
  const unsub=subscribeToUpdates(()=>void manual(true));
  const emitter=native.addListener("progress",e=>setProgress(e.percent));
  const active=AppState.addEventListener("change",s=>{if(s==="active")void manual(false)});
  return ()=>{seq.current++;unsub();emitter.remove();clearTimeout(timer);active.remove()};
 },[manual]);
 useEffect(()=>{
  if(!bridge||stage!=="permission")return;
  const native=bridge;
  const sub=AppState.addEventListener("change",s=>{
   if(s==="active") void native.canInstall().then(ok=>{if(ok)setStage("install")}).catch(()=>setStage("failed"))
  });
  return ()=>sub.remove()
 },[stage]);
 if(!bridge||stage==="idle")return null;
 const native=bridge;
 const partner=native.packageName==="in.rentalos.rentdesk";
 const title=partner?"RentalOS Partner":"RentalOS";
 function close(){
   if(stage==="loading")return;
   seq.current++;visible.current=false;setStage("idle");
   if(version&&stage==="available")void AsyncStorage.setItem(lastKey,version.code+":"+(Date.now()+86400000)).catch(()=>undefined)
 }
 async function download(){
   if(!version)return;
   setStage("loading");setProgress(0);
   try{
    await native.download(version.code,version.sha256,version.size);
    setStage(await native.canInstall()?"install":"permission");
   }catch{setStage("failed")}
 }
 async function install(){
  if(!version)return;
  try{
   if(!await native.canInstall()){setStage("permission");return}
   await native.install(version.code,version.sha256);
   close()
  }catch{setStage("failed")}
 }
 const msg={
   available:t("Update without uninstalling. Your existing app data stays on this device."),
   checking:t("Checking for updates…"),
   current:t("You have the latest version."),
   loading:progress<100?t("Downloading update")+" · "+progress+"%":t("Checking the download and signature…"),
   install:t("The update is verified. Confirm Update in Android to finish."),
   permission:t("Android needs your permission to install this signed update. Allow this app in Settings, then return here."),
   failed:t("Could not complete the update. Retry or use the official download. Keep your installed app.")
 }[stage];
 return <Modal visible transparent animationType="fade" onRequestClose={close}>
 <View style={{flex:1,justifyContent:"center",padding:22,backgroundColor:"#0008"}}>
 <ScrollView contentContainerStyle={{padding:22,gap:16}} style={{flexGrow:0,backgroundColor:c.card,borderRadius:26}}>
 <Text style={{fontWeight:"700",color:c.primary}}>{title} · {native.versionName}</Text>
 <Text style={{fontWeight:"800",fontSize:23,color:c.text}}>{stage==="available"&&version?t("Update available")+" · "+version.version:t("App updates")}</Text>
 <Text accessibilityLiveRegion="polite" style={{color:c.text,lineHeight:23,fontSize:16}}>{msg}</Text>
 {stage==="checking"&&<ActivityIndicator color={c.primary}/>}
 {stage==="available"&&version&&<Button title={t("Update now")+" · "+Math.ceil(version.size/1048576)+" MB"} onPress={()=>void download()}/>}
 {stage==="loading"&&<View style={{height:7,borderRadius:9,backgroundColor:c.soft}}><View style={{backgroundColor:c.primary,width:(progress+"%") as `${number}%`,height:7,borderRadius:9}}/></View>}
 {stage==="permission"&&<Button title={t("Open Android settings")} onPress={()=>void native.settings().catch(()=>setStage("failed"))}/>}
 {stage==="install"&&<Button title={t("Install update")} onPress={()=>void install()}/>}
 {stage==="failed"&&<Button title={t("Try again")} onPress={()=>void manual(true)}/>}
 {(stage==="failed"||stage==="permission")&&<Button kind="ghost" title={t("Download from website")} onPress={()=>{const url=web+"/downloads/"+(partner?"landlord":"tenant")+".apk";void Linking.openURL(url).catch(()=>Alert.alert(title,url))}}/>}
 {stage!=="loading"&&<Button kind="ghost" title={stage==="available"?t("Later"):t("Close")} onPress={close}/>}
 </ScrollView></View></Modal>
}
