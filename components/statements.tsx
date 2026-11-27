import {statementCycle} from "@/utils/card-statement";
import type {ArchiveReport} from "@/utils/archived-months";
import type {Iou} from "@/types/schema";
import SnapshotDetails from "@/components/snapshot-details";
import {linkStatement} from "@/services/statement-schedule";
import {resolveOccurrence,type Schedule} from "@/services/schedules";
import {snapshotParts,writeSnapshotParts} from "@/services/finalized-snapshot";
import {digestStringAsync,CryptoDigestAlgorithm} from "expo-crypto";
import { useEffect,useState } from "react";
import { View } from "react-native";
import { Button,Text,TextInput } from "react-native-paper";
import { router } from "expo-router";
import { collection,doc,onSnapshot,query,runTransaction,serverTimestamp,where } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import { localDate } from "@/utils/schedules";
import { dateKey } from "@/utils/reminders";
import { formatCurrency } from "@/utils/number";
import { toPaise } from "@/utils/month-report";
import type { Expense,Investment,CreditCardPayment,PaymentMethod } from "@/types/schema";
type Statement={id:string;start:string;close:string;due:string;entered:number;charges:number;signature?:string;digest?:string;partCount?:number;opening?:number;closing?:number;credits?:number};
export default function Statements({card,expenses,investments,payments,archiveReports,ious}:{card:PaymentMethod;expenses:Expense[];investments:Investment[];payments:CreditCardPayment[];archiveReports:ReadonlyMap<string,ArchiveReport>;ious:Iou[]}){
    const uid=useAuth().user?.uid, now=new Date(),today=dateKey(now);
    const [start,setStart]=useState(dateKey(new Date(now.getFullYear(),now.getMonth(),1))),[end,setEnd]=useState(today),[due,setDue]=useState(today),[amount,setAmount]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
    const [rows,setRows]=useState<Statement[]>([]);
    useEffect(()=>uid?onSnapshot(query(collection(db,"users",uid,"statements"),where("cardId","==",card.id)),snap=>setRows(snap.docs.map(row=>({...row.data(),id:row.id}) as Statement)),()=>setError("Could not load statements.")):undefined,[uid,card.id]);
    const [schedules,setSchedules]=useState<Schedule[]>([]),[links,setLinks]=useState<Record<string,{scheduleId:string;next:string}>>({});
    useEffect(()=>{
        if(!uid)return;
        const stopSchedules=onSnapshot(query(collection(db,"users",uid,"schedules"),where("template.paymentMethod.id","==",card.id)),snap=>setSchedules(snap.docs.filter(row=>row.get("kind")==="creditCardPayments").map(row=>({...row.data(),id:row.id}) as Schedule)),()=>setError("Cannot load planned payments."));
        const stopLinks=onSnapshot(collection(db,"users",uid,"statementLinks"),snap=>setLinks(Object.fromEntries(snap.docs.map(row=>[row.id,{scheduleId:row.get("scheduleId"),next:row.get("next")}]))),()=>setError("Cannot load statement links."));
        return ()=>{stopSchedules();stopLinks();};
    },[uid,card.id]);
    async function perform(work:()=>Promise<void>){setBusy(true);try{await work();setError("");}catch(e){setError(e instanceof Error?e.message:"Could not update payment.");}finally{setBusy(false);}}
    const charges=(from:string,through:string)=>[...expenses.filter(row=>row.paymentMethod.id===card.id).map(row=>({key:"expense/"+row.id,day:dateKey(row.date),amount:toPaise(row.amount)})),...investments.filter(row=>row.paymentMethod?.id===card.id).map(row=>({key:"investment/"+row.id,day:dateKey(row.date),amount:toPaise(row.amount)}))].filter(row=>row.day>=from && row.day<=through).sort((first,second)=>first.key.localeCompare(second.key));
    const overlaps=(from:string,to:string)=>[...archiveReports.keys()].some(month=>month>=from.slice(0,7) && month<=to.slice(0,7));
    const archived=new Map([...archiveReports].map(([month,report])=>[month,report.cardDelta[card.id]??0]));
    const movements=[...charges("","9999"),...payments.filter(r=>r.paymentMethod.id===card.id).map(r=>({key:"payment/"+r.id,day:dateKey(r.date),amount:-toPaise(r.amount)})),
        ...ious.filter(r=>r.paymentMethod.id===card.id).map(r=>({key:(r.reportingMethodId?"repayment/":"legacy/")+r.id,day:r.reportingMethodId?dateKey(r.createdAt):r.createdMonthKey,amount:-Math.max(0,toPaise(r.initialAmount)-toPaise(r.amountLeft))})).filter(r=>r.amount!==0)];
    const cycle=statementCycle(start,end,movements,archived),current=cycle.entries,total=cycle.charges;
    const [changed,setChanged]=useState<Record<string,boolean>>({});
    const liveSignatures=JSON.stringify(rows.map(row=>[row.id,JSON.stringify(row.opening===undefined?charges(row.start,row.close):statementCycle(row.start,row.close,movements,archived).entries),row.digest??"",row.signature??""]));
    useEffect(()=>{let live=true;
        const items=JSON.parse(liveSignatures) as string[][];
        Promise.all(items.map(async ([id,serialized,digest,legacy])=>[id,digest?(await digestStringAsync(CryptoDigestAlgorithm.SHA256,serialized))!==digest:serialized!==legacy])).then(results=>{if(live)setChanged(Object.fromEntries(results));}).catch(()=>{if(live)setError("Could not compare finalized statements.");});
        return ()=>{live=false;};
    },[liveSignatures]);
    async function save(){if(!uid)return;setBusy(true);try{
        [start,end,due].forEach(localDate);const entered=toPaise(Number(amount));if(!amount.trim() || entered<0 || end<start || end>today || due<end)throw new Error("Check the cycle, due date, and statement amount.");
        const ref=doc(db,"users",uid,"statements",card.id+"_"+end);
        const parts=snapshotParts(current),digest=await digestStringAsync(CryptoDigestAlgorithm.SHA256,JSON.stringify(current));
        await runTransaction(db,async tx=>{if((await tx.get(ref)).exists())throw new Error("Statement already finalized for that closing date.");
            writeSnapshotParts(tx,ref,parts);
            tx.set(ref,{cardId:card.id,start,close:end,due,entered,charges:total,opening:cycle.opening,closing:cycle.closing,credits:cycle.credits,partCount:parts.length,digest,createdAt:serverTimestamp()});});
        setError("");setAmount("");
    }catch(failure){setError(failure instanceof Error?failure.message:"Could not save statement.");}finally{setBusy(false);}}
    return <View style={{gap:8}}><Text variant="titleMedium">{card.name} statements</Text>
        <TextInput label="Cycle starts (YYYY-MM-DD)" value={start} onChangeText={setStart}/><TextInput label="Cycle closes" value={end} onChangeText={setEnd}/><TextInput label="Payment due" value={due} onChangeText={setDue}/>
        <Text>{overlaps(start,end)?"Restore compacted detail to calculate this cycle.":"Calculated charges "+formatCurrency(total/100)}</Text><TextInput label="Entered statement amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad"/>
        {cycle.partial?<Text>This cycle has month-only entries. Choose a full month or restore detailed entries first.</Text>:!overlaps(start,end)&&<Text>Opening {formatCurrency(cycle.opening/100)} · Credits {formatCurrency(cycle.credits/100)} · Closing {formatCurrency(cycle.closing/100)}</Text>}
        <Button disabled={busy||cycle.partial||overlaps(start,end)} onPress={save}>Finalize statement</Button>{!!error&&<Text>{error}</Text>}
        {rows.map(row=>{const paid=payments.filter(payment=>payment.statementId===row.id && payment.paymentMethod.id===card.id && dateKey(payment.date)<=today).reduce((sum,payment)=>sum+toPaise(payment.amount),0);
            const link=links[row.id],planned=schedules.find(s=>s.id===link?.scheduleId && s.next===link.next);
            return <View key={row.id}><Text>Closed {row.close} · due {row.due} · remaining {formatCurrency(Math.max(0,row.entered-paid)/100)}</Text>
            {row.opening!==undefined && <Text>Finalized opening {formatCurrency(row.opening/100)} · Closing {formatCurrency((row.closing??0)/100)}</Text>}
            <SnapshotDetails family="statements" id={row.id} parts={row.partCount} legacy={row.signature}/>
            {overlaps(row.start,row.close)?<Text>Finalized snapshot · restore detail to recheck charges.</Text>:changed[row.id]&&<Text>Ledger entries changed since this statement was finalized.</Text>}
            {paid<row.entered && !link && schedules.map(s=><Button disabled={busy} key={s.id} onPress={()=>perform(()=>linkStatement(row.id,s))}>Link {s.title} · {s.next} · {formatCurrency(s.template.amount)}</Button>)}
            {paid<row.entered && planned && <Button disabled={busy} onPress={()=>perform(()=>resolveOccurrence(planned,"record"))}>Record planned payment · {formatCurrency(planned.template.amount)}</Button>}
            {paid<row.entered && !planned && <Button onPress={()=>router.push({pathname:"/credit-card-payment/create",params:{paymentMethodId:card.id,statementId:row.id}})}>Record statement payment</Button>}</View>;
        })}</View>;
}
