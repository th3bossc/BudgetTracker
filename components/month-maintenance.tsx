import ClosingMaintenance from "@/components/closing-maintenance";
import {useCallback,useEffect,useRef,useState} from "react";
import {Platform,ScrollView,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {Appbar,Button,Text,TextInput} from "react-native-paper";
import {router} from "expo-router";
import {getDocumentAsync} from "expo-document-picker";
import {StorageAccessFramework,readAsStringAsync,writeAsStringAsync} from "expo-file-system/legacy";
import {maintenanceMonth} from "@/services/demo-compaction/client";
import type {Report,Status} from "@/services/demo-compaction/engine.mjs";
import {getMonthKey} from "@/utils/date";

async function saveLocal(text:string,month:string){
    const name="BudgetTracker-"+month+".json";
    if(Platform.OS==="web"){
        const url=URL.createObjectURL(new Blob([text],{type:"application/json"}));
        const link=document.createElement("a"); link.href=url;link.download=name;link.click();
        setTimeout(()=>URL.revokeObjectURL(url),10000);return true;
    }
    if(Platform.OS!=="android")throw new Error("Choose Android or web to export.");
    const permission=await StorageAccessFramework.requestDirectoryPermissionsAsync();
    if(!permission.granted)return false;
    const uri=await StorageAccessFramework.createFileAsync(permission.directoryUri,name,"application/json");
    await writeAsStringAsync(uri,text);return true;
}
async function selectLocal(){
    const result=await getDocumentAsync({type:"application/json",copyToCacheDirectory:true});
    if(result.canceled)return;
    const asset=result.assets[0];
    return Platform.OS==="web" && asset.file?asset.file.text():readAsStringAsync(asset.uri);
}
export default function MonthMaintenance({uid,allowNew}:{uid:string;allowNew:boolean}){
    const [month,setMonth]=useState(()=>{const now=new Date();return getMonthKey(new Date(now.getFullYear(),now.getMonth()-6,1));});
    const [status,setStatus]=useState<Status>(),[report,setReport]=useState<Report>(),[file,setFile]=useState<string>();
    const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
    const mounted=useRef(true),generation=useRef(0),running=useRef(false);
    useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
    const refresh=useCallback(async()=>{
        const epoch=++generation.current;
        setStatus(undefined);setReport(undefined);setFile(undefined);setMessage("");
        try{
            const engine=maintenanceMonth(uid,month),state=await engine.status();
            if(!mounted.current || generation.current!==epoch)return;
            if(state.phase==="other"){setMonth(state.month);return;}
            setStatus(state);
            const preview=await engine.preview();
            if(mounted.current && generation.current===epoch)setReport(preview);
        }catch(error){if(mounted.current && generation.current===epoch)setMessage(error instanceof Error?error.message:"Unable to preview month.");}
    },[uid,month]);
    useEffect(()=>{void refresh();},[refresh]);
    async function perform(action:(engine:ReturnType<typeof maintenanceMonth>)=>Promise<string>){
        if(running.current)return;
        running.current=true;setBusy(true);setMessage("");
        try{
            const engine=maintenanceMonth(uid,month);
            let feedback="";
            try{feedback=await action(engine);}finally{
                if(mounted.current){const state=await engine.status();if(mounted.current)setStatus(state);}
            }
            if(mounted.current){setMessage(feedback);const preview=await engine.preview();if(mounted.current)setReport(preview);}
        }catch(error){if(mounted.current)setMessage(error instanceof Error?error.message:"Operation failed.");}
        finally{running.current=false;if(mounted.current)setBusy(false);}
    }
    const phase=status?.phase;
    const locked=phase==="backup" || phase==="deleting" || phase==="restoring";
    async function batch(engine:ReturnType<typeof maintenanceMonth>){
        if(!file)throw new Error("Select the saved backup first.");
        const restoring=phase==="restoring" || phase==="compacted";
        const result=await (restoring?engine.restore(file,1):engine.compact(file,1));
        if(result==="interrupted")return "Checkpoint saved. You may leave and resume later.";
        setFile(undefined);return restoring?"Restore verified. Original rows are authoritative.":"Compaction complete. Monthly summary is authoritative.";
    }
    return <SafeAreaView style={{flex:1}}><Appbar.Header><Appbar.BackAction onPress={()=>router.back()}/><Appbar.Content title="Data & storage"/></Appbar.Header>
        <ScrollView contentContainerStyle={{maxWidth:560,width:"100%",alignSelf:"center",padding:16,gap:12}}>
        <Text variant="titleLarge">Compact or restore a month</Text><Text>Keep the verified backup file to restore individual entries.</Text>
        <TextInput accessibilityLabel="Ledger month" label="Month (YYYY-MM)" editable={!busy&&!locked} value={month} onChangeText={setMonth}/>
        <Text accessibilityLiveRegion="polite">State: {phase??"checking"}{locked?" · checkpoint "+status?.cursor:""}</Text>
        {report && <View><Text variant="titleMedium">Month preview</Text>{Object.entries(report.totals).map(([family,value])=><Text key={family}>{family}: {value.count} · ₹{(value.paise/100).toFixed(2)}</Text>)}
        <Text>Linked expense references: {Object.keys(report.linkedExpenses).length}</Text></View>}
        <Text>Only expenses, incomes and investments are removed. IOUs, repayments, payments, budgets and account configuration stay online. Restore to inspect individual transactions.</Text>
        {phase==="raw" && !allowNew && <Text>New compactions are paused. Choose an archived month to restore it.</Text>}
        {phase==="raw" && allowNew && <Button disabled={busy||!report} mode="contained" onPress={()=>perform(async engine=>{await engine.begin();return "Month locked. Save a backup before continuing.";})}>Lock month for backup</Button>}
        {phase==="backup" && <Button disabled={busy} onPress={()=>perform(async engine=>await saveLocal(await engine.export(),month)?"Backup exported. Select the saved file to continue.":"Export cancelled.")}>Save local backup</Button>}
        {phase && ["backup","compacted","restoring","deleting"].includes(phase) && <Button disabled={busy} onPress={()=>perform(async()=>{setFile(undefined);const selected=await selectLocal();if(selected)setFile(selected);return selected?"Backup selected. Its identity and contents will be verified before changes.":"File selection cancelled.";})}>Select saved backup</Button>}
        {file && phase && ["backup","compacted","restoring","deleting"].includes(phase) && <Button mode="contained" disabled={busy} onPress={()=>perform(batch)}>{phase==="backup"?"Verify and compact":phase==="compacted"?"Verify and restore":phase==="deleting"?"Resume compaction":"Resume restore"}</Button>}
        {(phase==="backup" || (phase==="restoring"&&!status?.cursor)) && <Button disabled={busy} onPress={()=>perform(async engine=>{await engine.cancel();setFile(undefined);return "Cancelled without removing records.";})}>Cancel operation</Button>}
        {locked && <Text>Progress is saved after each batch of up to 50 rows. To resume, reselect BudgetTracker-{month}.json for this account.</Text>}
        <Text accessibilityLiveRegion="polite">{busy?"Working…":message}</Text>
        <ClosingMaintenance/></ScrollView></SafeAreaView>;
}
