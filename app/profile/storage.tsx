import ClosingMaintenance from "@/components/closing-maintenance";
import { collection,doc,getDocsFromServer,limit,query,getDocFromServer } from "firebase/firestore";
import { useEffect, useState } from "react";
import { Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Appbar, Button, Text, TextInput } from "react-native-paper";
import { StorageAccessFramework, readAsStringAsync, writeAsStringAsync } from "expo-file-system/legacy";
import { getDocumentAsync } from "expo-document-picker";
import { auditQueryKeys, backupLockEnabled,lockBackupMonth,unlockBackupMonth,captureMonth, verifyMonth } from "@/services/month-backup";
import { getMonthKey } from "@/utils/date";
import { auth,db,demoCompactionEnabled } from "@/services/firebase";
import MonthMaintenance from "@/components/month-maintenance";
import {useAuth} from "@/hooks/use-auth";
export default function Storage(){
    const {user}=useAuth();
    const [access,setAccess]=useState({uid:"",allowNew:false});
    useEffect(()=>{
        let current=true;
        if(user && !demoCompactionEnabled) {
            getDocFromServer(doc(db,"releaseConfig","maintenance")).then(async snapshot=>{
                if(snapshot.get("readerVersion")!==1)return;
                const allowNew=snapshot.get("enabled")===true;
                const resume=allowNew || (await getDocFromServer(doc(db,"users",user.uid,"maintenance","active"))).exists() ||
                    !(await getDocsFromServer(query(collection(db,"users",user.uid,"monthlySummaries"),limit(1)))).empty;
                if(current)setAccess({uid:resume?user.uid:"",allowNew});
            }).catch(()=>{if(current)setAccess({uid:"",allowNew:false});});
        }
        return ()=>{current=false;};
    },[user]);
    if(demoCompactionEnabled || (user && access.uid===user.uid))return user?<MonthMaintenance key={user.uid} uid={user.uid} allowNew={demoCompactionEnabled||access.allowNew}/>:<Text>Sign in to the local emulator account first.</Text>;
    return <BackupOnly/>;
}
function BackupOnly(){
    const [month,setMonth]=useState(()=>{const now=new Date();return getMonthKey(new Date(now.getFullYear(),now.getMonth()-6,1));});
    const [backup,setBackup]=useState<Awaited<ReturnType<typeof captureMonth>>>();
    const [busy,setBusy]=useState(false); const [message,setMessage]=useState("");
    const [operation,setOperation]=useState("");const [cancel,setCancel]=useState(false);
    async function run(action:()=>Promise<void>){setBusy(true);setMessage("");try{await action();}catch(error){setMessage(error instanceof Error?error.message:"Operation failed.");}finally{setBusy(false);}}
    async function save(){
        if(!backup || !auth.currentUser || backup.payload.uid !== auth.currentUser.uid) throw new Error("Account changed. Preview again.");
        const filename="BudgetTracker-"+month+".json";const content=JSON.stringify(backup);
        if(Platform.OS==="web"){const url=URL.createObjectURL(new Blob([content],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
        else if(Platform.OS==="android"){const permission=await StorageAccessFramework.requestDirectoryPermissionsAsync();if(!permission.granted)return;const uri=await StorageAccessFramework.createFileAsync(permission.directoryUri,filename,"application/json");await writeAsStringAsync(uri,content);}
        else throw new Error("Export on Android or web.");
        setMessage("Reselect the saved file to compare it with the online month.");
    }
    async function verify(){
        const result=await getDocumentAsync({type:"application/json",copyToCacheDirectory:false});if(result.canceled)return;
        const asset=result.assets[0];
        const contents=Platform.OS==="web" && asset.file?await asset.file.text():await readAsStringAsync(asset.uri);
        await verifyMonth(contents,month);
        if(operation){await unlockBackupMonth(month,operation);setOperation("");}
        setMessage("Verified: file integrity, identity, and current online records match.");
    }
    return <SafeAreaView style={{flex:1}}><Appbar.Header><Appbar.BackAction onPress={()=>router.back()}/><Appbar.Content title="Data & storage"/></Appbar.Header>
    <ScrollView contentContainerStyle={{width:"100%",maxWidth:560,alignSelf:"center",padding:16,gap:16}}>
        <Text variant="titleLarge">Back up a month</Text><Text>Exports expenses, income and investments only. The file contains private ledger data; keep it somewhere safe. No online records are changed.</Text>
        <TextInput label="Month (YYYY-MM)" editable={!busy&&!operation} value={month} onChangeText={value=>{setMonth(value);setBackup(undefined);setMessage("");setCancel(false);}}/>
        {backupLockEnabled && <Button disabled={busy||!!operation} onPress={()=>run(async()=>{setOperation(await lockBackupMonth(month));setBackup(await captureMonth(month));})}>Lock month and preview backup</Button>}
        {backupLockEnabled && <Button disabled={busy} onPress={()=>cancel?run(async()=>{await unlockBackupMonth(month,operation||undefined);setOperation("");setCancel(false);setBackup(undefined);setMessage("Backup cancelled. Original records retained.");}):setCancel(true)}>{cancel?"Confirm release of backup lock for "+month:"Cancel or recover an interrupted backup lock"}</Button>}
        <Button disabled={busy} onPress={()=>run(async()=>{setBackup(undefined);setBackup(await captureMonth(month));})}>Preview month</Button>
        {backup && <>{Object.entries(backup.payload.totals).map(([name,total])=><Text key={name}>{name}: {total.count} · ₹{(total.paise/100).toFixed(2)}</Text>)}<Button mode="contained" disabled={busy} onPress={()=>run(save)}>Save local backup</Button></>}
        <Button disabled={busy} onPress={()=>run(verify)}>Select and verify saved file</Button>
        <Button disabled={busy} onPress={()=>run(async()=>setMessage(await auditQueryKeys()))}>Audit all history (reads all rows)</Button>
        <Text accessibilityLiveRegion="polite">{busy?"Working…":message}</Text>
        <Text>Compaction and restore are not enabled. {operation?"Month locked for export. Verify the saved file or cancel to release.":"An ordinary preview compares the online data without locking it."}</Text>
    <ClosingMaintenance/></ScrollView></SafeAreaView>;
}
