import {Alert, AppState, Linking} from "react-native";
import {requireOptionalNativeModule} from "expo";
import type {useRouter} from "expo-router";
type Router = ReturnType<typeof useRouter>;
import {activeLanguage} from "./current-language";
import {notificationDestination,publicFormUrl,type Notice,type Portal} from "./notification-destination";
import {manualUpdate} from "./release";

const bridge=requireOptionalNativeModule<{openForm:(url:string)=>Promise<void>}>("RentalUpdater");
export function openNotice(n:Notice,role:Portal,router:Router){
 const destination=notificationDestination(n,role);
 if(!destination){Alert.alert(n.title||"RentalOS",n.body||"");return}
 if(destination==="/app-update"){if(process.env.EXPO_PUBLIC_DISTRIBUTION!=="play")manualUpdate();return}
 const url=publicFormUrl(destination,activeLanguage()==="hi");
 if(!url){router.push(destination as never);return}
 const open=async()=>{
   if(bridge){
     try{await bridge.openForm(url);return}catch{}
   }
   try{await Linking.openURL(url)}catch{Alert.alert("RentalOS",url)}
 };
 if(AppState.currentState==="active"){void open();return}
 const sub=AppState.addEventListener("change",state=>{if(state==="active"){sub.remove();void open()}});
 setTimeout(()=>sub.remove(),15000);
}
