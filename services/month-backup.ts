import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { auth, db } from "./firebase";
import { collection, doc, getDocsFromServer, runTransaction } from "firebase/firestore";
import { getMonthKey } from "@/utils/date";
import { monthReport, toPaise } from "@/utils/month-report";

const collections = ["expenses","incomes","investments"] as const;
type TypedField = { timestampValue?: string; integerValue?: string; doubleValue?: number; stringValue?: string; mapValue?: { fields?: Record<string,TypedField> } };
type Source = { collection: typeof collections[number]; id: string; fields: Record<string,TypedField> };
function canonical(value: unknown): string {
    if (Array.isArray(value)) return "["+value.map(canonical).join(",")+"]";
    if (value && typeof value === "object") return "{"+Object.entries(value).sort(([first],[second])=>first<second?-1:first>second?1:0).map(([key,child])=>JSON.stringify(key)+":"+canonical(child)).join(",")+"}";
    return JSON.stringify(value);
}
export function retentionCutoff(now=new Date()) { return getMonthKey(new Date(now.getFullYear(),now.getMonth()-5,1)); }
export const backupLockEnabled=process.env.EXPO_PUBLIC_VERIFIED_BACKUP_RULES==="1";
export async function lockBackupMonth(month:string){
    if(!backupLockEnabled)throw new Error("Backup lock rules have not been enabled for this build.");
    const uid=auth.currentUser?.uid;
    if(!uid || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month>=retentionCutoff())throw new Error("Choose an eligible month.");
    const ref=doc(db,"users",uid,"maintenance","active"),operation=doc(collection(db,"users",uid,"maintenance")).id;
    const [year,number]=month.split("-").map(Number);
    return runTransaction(db,async tx=>{
        const current=await tx.get(ref);
        if(current.exists())throw new Error("A backup is already locked for "+current.get("month")+". Finish it or explicitly cancel it first.");
        tx.set(ref,{operation,month,start:new Date(year,number-1,1),end:new Date(year,number,1),phase:"backup"});
        return operation;
    });
}
export async function unlockBackupMonth(month:string,expected?:string){
    if(!backupLockEnabled)throw new Error("Backup locks are not enabled.");
    const uid=auth.currentUser?.uid;if(!uid)throw new Error("Sign in first.");
    const ref=doc(db,"users",uid,"maintenance","active");
    await runTransaction(db,async tx=>{
        const current=await tx.get(ref);
        if(!current.exists() || current.get("phase")!=="backup" || current.get("month")!==month || (expected && current.get("operation")!==expected))throw new Error("Backup lock changed; nothing was released.");
        tx.delete(ref);
    });
}
export async function captureMonth(month: string) {
    const user=auth.currentUser;
    if (!user) throw new Error("Sign in first.");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month>=retentionCutoff()) throw new Error("Choose a month older than the six retained calendar months.");
    const token=await user.getIdToken();
    const project=auth.app.options.projectId!;
    const prefix="projects/"+project+"/databases/(default)/documents/users/"+user.uid;
    const [year,number]=month.split("-").map(Number);
    const bounds=[new Date(year,number-1,1),new Date(year,number,1)];
    const groups=await Promise.all(collections.map(async name=>{
        const response=await fetch("https://firestore.googleapis.com/v1/"+prefix+":runQuery",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({structuredQuery:{from:[{collectionId:name}],where:{compositeFilter:{op:"AND",filters:bounds.map((date,index)=>({fieldFilter:{field:{fieldPath:"date"},op:index?"LESS_THAN":"GREATER_THAN_OR_EQUAL",value:{timestampValue:date.toISOString()}}}))}}}})});
        if(!response.ok) throw new Error("Could not read the online ledger. Nothing was changed.");
        const result: {document?:{ name:string;fields:Source["fields"] }; error?:unknown}[]=await response.json();
        return result.flatMap(item=>{
            if(item.error) throw new Error("Incomplete server response.");
            if(!item.document) return [];
            const {fields,name:path}=item.document;
            if(!path.startsWith(prefix+"/"+name+"/")) throw new Error("Unexpected source path.");
            return [{collection:name,id:path.slice((prefix+"/"+name+"/").length),fields}];
        }).sort((first,second)=>first.id<second.id?-1:first.id>second.id?1:0);
    }));
    if(auth.currentUser?.uid!==user.uid) throw new Error("Account changed. Start again.");
    const rows=groups.flat();
    const totals=Object.fromEntries(collections.map((name,index)=>[name,{count:groups[index].length,paise:groups[index].reduce((sum,row)=>{
        const amount=Number(row.fields.amount?.integerValue??row.fields.amount?.doubleValue);
        const paise=Math.round(amount*100);
        if(!Number.isSafeInteger(paise)||!Number.isSafeInteger(sum+paise)) throw new Error("Invalid amount. Review the month before exporting.");
        return sum+paise;
    },0)}]));
    const breakdown=monthReport(rows.map(row=>{
        const dimension=row.collection==="expenses"?"category":row.collection==="incomes"?"source":"type";
        const id=(field:string)=>row.fields[field]?.mapValue?.fields?.id?.stringValue;
        return {family:row.collection, paise:toPaise(Number(row.fields.amount?.integerValue??row.fields.amount?.doubleValue)),dimension:id(dimension)??"(unassigned)",method:id("paymentMethod")};
    }));
    const payload={version:1,currency:"INR",project,uid:user.uid,month,totals,breakdown,rows};
    const checksum=await digestStringAsync(CryptoDigestAlgorithm.SHA256,canonical(payload));
    return {payload,checksum};
}
export async function auditQueryKeys(){
    const uid=auth.currentUser?.uid;
    if(!uid) throw new Error("Sign in first.");
    const results=await Promise.all([...collections,"ious"].map(async family=>{
        const snapshot=await getDocsFromServer(collection(db,"users",uid,family));
        let missingDate=0, mismatchedMonth=0, missingDimension=0;
        for(const row of snapshot.docs){
            const data=row.data(), date=data[family==="ious"?"createdAt":"date"]?.toDate?.();
            if(!date)missingDate++;
            else if((family==="ious"?data.createdMonthKey??data.monthKey:data.monthKey)!==getMonthKey(date))mismatchedMonth++;
            const fields=family==="expenses"?["category","paymentMethod"]:family==="incomes"?["source"]:family==="investments"?["type"]:["expense","paymentMethod"];
            if(fields.some(field=>!data[field]?.id))missingDimension++;
        }
        return family+": "+snapshot.size+" inspected, "+missingDate+" missing dates, "+mismatchedMonth+" month-key issues, "+missingDimension+" incomplete references";
    }));
    if(auth.currentUser?.uid!==uid)throw new Error("Account changed.");
    return results.join("\n");
}
export async function verifyMonth(contents:string,month:string) {
    const file=JSON.parse(contents);
    if(file.payload?.uid!==auth.currentUser?.uid || file.payload?.month!==month || file.payload?.project!==auth.app.options.projectId) throw new Error("This backup belongs to a different account, project, or month.");
    if(await digestStringAsync(CryptoDigestAlgorithm.SHA256,canonical(file.payload))!==file.checksum) throw new Error("The backup checksum does not match.");
    const live=await captureMonth(month);
    if(live.checksum!==file.checksum) throw new Error("The saved file differs from the current online records.");
    return live;
}
