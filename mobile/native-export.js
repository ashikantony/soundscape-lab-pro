import {Capacitor} from "@capacitor/core";
import {Filesystem, Directory} from "@capacitor/filesystem";
import {Share} from "@capacitor/share";

if (Capacitor.isNativePlatform()) {
  if(Capacitor.getPlatform()==="android")window.studioSpeech=Capacitor.registerPlugin("StudioSpeech");
  window.nativeSaveBlob = async (blob, name) => {
    try {
      if (blob.size > 100000000) throw Error("Mobile exports are limited to 100 MB.");
      const data = await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(",")[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(blob);
      });
      const safe=name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const result=await Filesystem.writeFile({path:"exports/"+Date.now()+"-"+safe,
        directory:Directory.Cache,data,recursive:true});
      await Share.share({title:"Save or share export",url:result.uri,dialogTitle:"Save or share"});
    } catch (error) {
      if(!String(error?.message||error).toLowerCase().includes("cancel"))
        window.alert("Export failed. "+(error?.message||error));
    }
  };
}
