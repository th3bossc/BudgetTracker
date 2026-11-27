import { addDoc, collection, doc, getDocFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, where } from "firebase/firestore";
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";
import { localDate, type Cadence } from "@/utils/schedules";
import { dateKey } from "@/utils/reminders";
import { commitOccurrence } from "./occurrence-transaction";
export const templateKinds=["expenses","incomes","creditCardPayments"] as const;
export type TemplateKind=typeof templateKinds[number];
export type Schedule={id:string;kind:TemplateKind;title:string;next:string;cadence:Cadence;anchorDay:number;template:{amount:number;description:string;[key:string]:unknown}};
export async function createSchedule(kind:TemplateKind,sourceId:string,first:string,cadence:Cadence) {
    const uid=getCurrentUserId(); const firstDate=localDate(first);
    if(!templateKinds.includes(kind) || !["weekly","monthly"].includes(cadence) || first<dateKey(new Date())) throw new Error("Choose today or a future date.");
    const source=await getDocFromServer(doc(db,"users",uid,kind,sourceId)); if(!source.exists()) throw new Error("Original entry no longer exists.");
    const raw=source.data(); const template:Schedule["template"]={amount:raw.amount,description:raw.description || ""};
    if(!Number.isFinite(template.amount) || template.amount<=0) throw new Error("Invalid original amount.");
    for(const field of kind==="expenses"?["category","paymentMethod"]:kind==="incomes"?["source","bankAccount"]:["bankAccount","paymentMethod"]){
        if(raw[field]?.id) template[field]=raw[field];
        else if(kind!=="incomes" || field!=="bankAccount") throw new Error("Original entry has incomplete references.");
    }
    await addDoc(collection(db,"users",uid,"schedules"),{kind,title:template.description || raw.category?.name || raw.source?.name || "Card payment",cadence,anchorDay:firstDate.getDate(),next:first,template,createdAt:serverTimestamp()});
}
export function watchAgenda(uid:string,today:string,compact:boolean,next:(rows:Schedule[])=>void,fail:(error:Error)=>void) {
    const horizon=localDate(today);horizon.setDate(horizon.getDate()+30);
    return onSnapshot(query(collection(db,"users",uid,"schedules"),...(compact?[where("next",">=",today)]:[]),where("next","<=",dateKey(horizon)),orderBy("next"),...(compact?[limit(3)]:[])),snap=>next(snap.docs.map(row=>({...row.data(),id:row.id}) as Schedule)),fail);
}
export function resolveOccurrence(item:Schedule,action:"record"|"skip"){
    return commitOccurrence(db,getCurrentUserId(),item,action);
}
