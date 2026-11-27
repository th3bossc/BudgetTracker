import { doc,runTransaction,serverTimestamp,type Firestore } from "firebase/firestore";
import { localDate,nextDue } from "../utils/schedules.ts";
import type { Schedule } from "./schedules";
export async function commitOccurrence(db:Firestore,uid:string,item:Schedule,action:"record"|"skip"){
    const id=item.id+"_"+item.next;
    const schedule=doc(db,"users",uid,"schedules",item.id), occurrence=doc(db,"users",uid,"occurrences",id);
    await runTransaction(db,async transaction=>{
        const [current,previous]=await Promise.all([transaction.get(schedule),transaction.get(occurrence)]);
        if(previous.exists()){if(previous.get("action")===action)return;throw new Error("Occurrence was already resolved.");}
        if(!current.exists() || current.get("next")!==item.next)throw new Error("Schedule changed. Review the new date.");
        const data=current.data() as Schedule;
        if(!["expenses","incomes","creditCardPayments"].includes(data.kind) || (data.revision??0)!==(item.revision??0) || data.template.amount!==item.template.amount)throw new Error("Schedule changed. Review the new amount.");
        const linkRef=doc(db,"users",uid,"occurrenceStatements",id);
        const link=data.kind==="creditCardPayments"?await transaction.get(linkRef):undefined;
        const statementId=link?.get("statementId");
        if(action==="record"){
            const actual=doc(db,"users",uid,data.kind,id);
            if((await transaction.get(actual)).exists())throw new Error("An actual with this ID already exists.");
            transaction.set(actual,{...data.template,...(statementId?{statementId}:{}),date:localDate(item.next),monthKey:item.next.slice(0,7),occurrenceId:id,createdAt:serverTimestamp()});
        }
        if(action==="skip" && statementId){
            transaction.delete(linkRef);transaction.delete(doc(db,"users",uid,"statementLinks",statementId));
        }
        transaction.set(occurrence,{scheduleId:item.id,originalDate:item.next,action,actualId:action==="record"?id:null,createdAt:serverTimestamp()});
        transaction.update(schedule,{next:nextDue(item.next,data.cadence,data.anchorDay)});
    });
}
