import SnapshotDetails from "@/components/snapshot-details";
import {invalidateClosing} from "@/services/account-checkpoints";
import {snapshotParts,writeSnapshotParts} from "@/services/finalized-snapshot";
import { useCallback,useEffect,useState } from "react";
import { View } from "react-native";
import { Button,List,Text,TextInput } from "react-native-paper";
import { collection,doc,onSnapshot,query,runTransaction,serverTimestamp,where } from "firebase/firestore";
import { CryptoDigestAlgorithm,digestStringAsync } from "expo-crypto";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import { toPaise } from "@/utils/month-report";
import { dateKey } from "@/utils/reminders";
import { localDate } from "@/utils/schedules";
import { formatCurrency } from "@/utils/number";
import type { BankAccount } from "@/types/schema";
import type { Movement } from "@/utils/bank-ledger";
type Snapshot={id:string;day:string;signature:string;statement:number;adjusted:boolean;partCount?:number;rows?:Movement[]};
export default function Reconciliation({account,movements}:{account:BankAccount;movements:Movement[]}){
    const uid=useAuth().user?.uid;
    const [date,setDate]=useState(dateKey(new Date())),[amount,setAmount]=useState(""),[note,setNote]=useState("");
    const [preview,setPreview]=useState<{signature:string;tracked:number;statement:number;day:string;rows:Movement[]}>(),[history,setHistory]=useState<Snapshot[]>([]);
    const [flags,setFlags]=useState<Record<string,boolean>>({}),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
    const relevant=useCallback((day:string,ignore?:string)=>movements.filter(row=>row.bank===account.id && row.day<=day && row.id!==ignore).sort((first,second)=>first.id.localeCompare(second.id)),[movements,account.id]);
    const sign=useCallback((rows:Movement[])=>digestStringAsync(CryptoDigestAlgorithm.SHA256,JSON.stringify([toPaise(account.openingBalance),rows.map(row=>[row.id,row.day,row.paise])])),[account.openingBalance]);
    useEffect(()=>uid?onSnapshot(query(collection(db,"users",uid,"reconciliations"),where("bankId","==",account.id)),snap=>setHistory(snap.docs.map(row=>({...row.data(),id:row.id}) as Snapshot).sort((first,second)=>second.day.localeCompare(first.day))),()=>setMessage("Could not load reconciliation history.")):undefined,[uid,account.id]);
    useEffect(()=>{let live=true;void Promise.all(history.map(async snapshot=>[snapshot.id,await sign(relevant(snapshot.day,"adjustments/"+snapshot.id))!==snapshot.signature] as const)).then(result=>{if(live)setFlags(Object.fromEntries(result));}).catch(()=>live&&setMessage("Could not verify stored reconciliation."));return()=>{live=false;};},[history,relevant,sign]);
    async function inspect(){
        try{localDate(date);if(!amount.trim() || date>dateKey(new Date()))throw new Error("Choose a date through today and enter the statement balance.");
            const rows=relevant(date),month=date.slice(0,7),day=localDate(date);
            if(rows.some(row=>row.day===month) && day.getDate()!==new Date(day.getFullYear(),day.getMonth()+1,0).getDate())throw new Error("This month has month-only movements. Choose month end or restore transaction detail first.");
            const statement=toPaise(Number(amount)),tracked=toPaise(account.openingBalance)+rows.reduce((sum,row)=>sum+row.paise,0);
            setPreview({day:date,statement,tracked,signature:await sign(rows),rows});setMessage("");
        }catch(error){setPreview(undefined);setMessage(error instanceof Error?error.message:"Cannot preview.");}
    }
    async function finalize(adjust:boolean){
        if(!preview || !uid)return;setBusy(true);
        try{
            if(await sign(relevant(preview.day))!==preview.signature)throw new Error("Ledger changed. Preview again.");
            if(adjust && !note.trim())throw new Error("Add a note before recording an adjustment.");
            const id=account.id+"_"+preview.day,ref=doc(db,"users",uid,"reconciliations",id),adjustment=doc(db,"users",uid,"bankAccountBalanceAdjustments",id);
            if(adjust)await invalidateClosing(uid,localDate(preview.day));
            await runTransaction(db,async transaction=>{
                if((await transaction.get(ref)).exists() || (adjust && (await transaction.get(adjustment)).exists()))throw new Error("A snapshot or adjustment already exists for this date.");
                const parts=snapshotParts(preview.rows);writeSnapshotParts(transaction,ref,parts);
                transaction.set(ref,{partCount:parts.length,bankId:account.id,day:preview.day,statement:preview.statement,tracked:preview.tracked,signature:preview.signature,adjusted:adjust,note:note.trim(),createdAt:serverTimestamp()});
                if(adjust)transaction.set(adjustment,{bankAccount:{id:account.id,name:account.name},date:localDate(preview.day),monthKey:preview.day.slice(0,7),amount:(preview.statement-preview.tracked)/100,note:note.trim(),createdAt:serverTimestamp()});
            });
            setPreview(undefined);setMessage("Reconciliation saved.");
        }catch(error){setMessage(error instanceof Error?error.message:"Could not finalize.");}finally{setBusy(false);}
    }
    return <View style={{gap:8}}><Text variant="titleMedium">Reconcile {account.name}</Text>
        <TextInput label="Statement through (YYYY-MM-DD)" value={date} onChangeText={value=>{setDate(value);setPreview(undefined);}}/>
        <TextInput label="Statement balance (₹)" value={amount} onChangeText={value=>{setAmount(value);setPreview(undefined);}} keyboardType="numbers-and-punctuation"/>
        <Button onPress={inspect}>Preview comparison</Button>
        {preview && <><Text>Tracked {formatCurrency(preview.tracked/100)} · Statement {formatCurrency(preview.statement/100)} · Difference {formatCurrency((preview.statement-preview.tracked)/100)}</Text>
        <List.Accordion title="Contributing movements">{preview.rows.map(row=><Text key={row.id}>{row.day} · {row.label} · {formatCurrency(row.paise/100)}</Text>)}</List.Accordion>
        <Button disabled={busy} onPress={()=>finalize(false)}>Save snapshot without adjustment</Button>
        {preview.statement!==preview.tracked && <><TextInput label="Adjustment note" value={note} onChangeText={setNote}/><Button disabled={busy} onPress={()=>finalize(true)}>Record {formatCurrency((preview.statement-preview.tracked)/100)} adjustment and save</Button></>}</>}
        {!!message && <Text>{message}</Text>}
        {history.map(item=><View key={item.id}><Text>{item.day} · Statement {formatCurrency(item.statement/100)}{flags[item.id]?(relevant(item.day).some(r=>r.day.length===7)?" · Restore detailed history to compare":" · Ledger changed since reconciliation"):""}</Text><SnapshotDetails family="reconciliations" id={item.id} parts={item.partCount} legacy={item.rows}/></View>)}
    </View>;
}
