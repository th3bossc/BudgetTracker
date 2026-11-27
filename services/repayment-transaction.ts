import { doc,runTransaction,serverTimestamp,type Firestore } from "firebase/firestore";
import { localDate } from "../utils/schedules.ts";
import { toPaise } from "../utils/month-report.ts";
export type RepaymentInput={iouId:string;key:string;date:string;amount:number;destination:"bankAccounts"|"paymentMethods";destinationId:string};
export function commitRepayment(db:Firestore,uid:string,input:RepaymentInput){
    const date=localDate(input.date),amount=toPaise(input.amount);
    if(amount<=0 || !["bankAccounts","paymentMethods"].includes(input.destination) || !input.destinationId || !input.key || !input.iouId)throw new Error("Enter amount, date, and receiving bank or card.");
    const receipt=doc(db,"users",uid,"repayments",input.key),iouRef=doc(db,"users",uid,"ious",input.iouId);
    return runTransaction(db,async transaction=>{
        const [iou,duplicate,target]=await Promise.all([transaction.get(iouRef),transaction.get(receipt),transaction.get(doc(db,"users",uid,input.destination,input.destinationId))]);
        if(duplicate.exists())throw new Error("This repayment has already been recorded.");
        if(!iou.exists() || !target.exists() || target.get("isArchived") || (input.destination==="paymentMethods" && !target.get("isCreditCard")))throw new Error("IOU or receiving account unavailable.");
        const raw=iou.data(),left=toPaise(raw.amountLeft);
        if(amount>left)throw new Error("Repayment exceeds the outstanding balance.");
        const expense=await transaction.get(doc(db,"users",uid,"expenses",raw.expense.id));
        let category=expense.get("category"), originalMethod=expense.get("paymentMethod");
        if(!expense.exists() && raw.expenseMonthKey){
            const summary=await transaction.get(doc(db,"users",uid,"monthlySummaries",raw.expenseMonthKey));
            const report=summary.get("report");
            const linked=report?.version===1 && Object.hasOwn(report.linkedExpenses??{},raw.expense.id) ? report.linkedExpenses[raw.expense.id] : null;
            if(linked){category={id:linked.category};originalMethod={id:linked.method};}
        }
        if(!category?.id || !originalMethod?.id)throw new Error("Original expense dimensions are missing.");
        const remaining=(left-amount)/100;
        transaction.set(receipt,{iouId:input.iouId,expense:raw.expense,category,originalMethod,date,monthKey:input.date.slice(0,7),amount:amount/100,amountPaise:amount,destination:input.destination,destinationId:input.destinationId,createdAt:serverTimestamp()});
        transaction.update(iouRef,{lastRepaymentId:input.key,legacyRecoveredPaise:raw.legacyRecoveredPaise??Math.max(0,toPaise(raw.initialAmount??raw.amountLeft)-left),amountLeft:remaining,isPaid:remaining===0,paidAt:remaining===0?date:null});
    });
}
