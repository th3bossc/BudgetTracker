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
type Statement={id:string;start:string;close:string;due:string;entered:number;charges:number;signature:string};
export default function Statements({card,expenses,investments,payments,compactedMonths}:{card:PaymentMethod;expenses:Expense[];investments:Investment[];payments:CreditCardPayment[];compactedMonths:string[]}){
    const uid=useAuth().user?.uid, now=new Date(),today=dateKey(now);
    const [start,setStart]=useState(dateKey(new Date(now.getFullYear(),now.getMonth(),1))),[end,setEnd]=useState(today),[due,setDue]=useState(today),[amount,setAmount]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
    const [rows,setRows]=useState<Statement[]>([]);
    useEffect(()=>uid?onSnapshot(query(collection(db,"users",uid,"statements"),where("cardId","==",card.id)),snap=>setRows(snap.docs.map(row=>({...row.data(),id:row.id}) as Statement)),()=>setError("Could not load statements.")):undefined,[uid,card.id]);
    const charges=(from:string,through:string)=>[...expenses.filter(row=>row.paymentMethod.id===card.id).map(row=>({key:"expense/"+row.id,day:dateKey(row.date),amount:toPaise(row.amount)})),...investments.filter(row=>row.paymentMethod?.id===card.id).map(row=>({key:"investment/"+row.id,day:dateKey(row.date),amount:toPaise(row.amount)}))].filter(row=>row.day>=from && row.day<=through).sort((first,second)=>first.key.localeCompare(second.key));
    const overlaps=(from:string,to:string)=>compactedMonths.some(month=>month>=from.slice(0,7) && month<=to.slice(0,7));
    const current=charges(start,end),total=current.reduce((sum,row)=>sum+row.amount,0);
    async function save(){if(!uid)return;setBusy(true);try{
        [start,end,due].forEach(localDate);const entered=toPaise(Number(amount));if(!amount.trim() || entered<0 || end<start || end>today || due<end)throw new Error("Check the cycle, due date, and statement amount.");
        const ref=doc(db,"users",uid,"statements",card.id+"_"+end);
        await runTransaction(db,async tx=>{if((await tx.get(ref)).exists())throw new Error("Statement already finalized for that closing date.");
            tx.set(ref,{cardId:card.id,start,close:end,due,entered,charges:total,signature:JSON.stringify(current),createdAt:serverTimestamp()});});
        setError("");setAmount("");
    }catch(failure){setError(failure instanceof Error?failure.message:"Could not save statement.");}finally{setBusy(false);}}
    return <View style={{gap:8}}><Text variant="titleMedium">{card.name} statements</Text>
        <TextInput label="Cycle starts (YYYY-MM-DD)" value={start} onChangeText={setStart}/><TextInput label="Cycle closes" value={end} onChangeText={setEnd}/><TextInput label="Payment due" value={due} onChangeText={setDue}/>
        <Text>{overlaps(start,end)?"Restore compacted detail to calculate this cycle.":"Calculated charges "+formatCurrency(total/100)}</Text><TextInput label="Entered statement amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad"/>
        <Button disabled={busy||overlaps(start,end)} onPress={save}>Finalize statement</Button>{!!error&&<Text>{error}</Text>}
        {rows.map(row=>{const paid=payments.filter(payment=>payment.statementId===row.id && payment.paymentMethod.id===card.id && dateKey(payment.date)<=today).reduce((sum,payment)=>sum+toPaise(payment.amount),0);
            return <View key={row.id}><Text>Closed {row.close} · due {row.due} · remaining {formatCurrency(Math.max(0,row.entered-paid)/100)}</Text>
            {overlaps(row.start,row.close)?<Text>Finalized snapshot · restore detail to recheck charges.</Text>:row.signature!==JSON.stringify(charges(row.start,row.close))&&<Text>Charges changed since this statement was finalized.</Text>}
            {paid<row.entered && <Button onPress={()=>router.push({pathname:"/credit-card-payment/create",params:{paymentMethodId:card.id,statementId:row.id}})}>Record statement payment</Button>}</View>;
        })}</View>;
}
