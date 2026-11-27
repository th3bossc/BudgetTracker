import type { Expense,Income,Investment,PaymentMethod,CreditCardPayment,AccountTransfer,BankAccountBalanceAdjustment,Iou } from "../types/schema";
import { toPaise } from "./month-report.ts";
import { dateKey } from "./reminders.ts";
export type Movement={id:string;bank:string;day:string;paise:number;label:string};
export function bankMovements(data:{expenses:Expense[];incomes:Income[];investments:Investment[];paymentMethods:PaymentMethod[];creditCardPayments:CreditCardPayment[];transfers:AccountTransfer[];adjustments:BankAccountBalanceAdjustment[];ious:Iou[]}){
    const methods=new Map(data.paymentMethods.map(method=>[method.id,method]));
    const bankFor=(id?:string)=>{const method=id?methods.get(id):undefined;return method?.isCreditCard?undefined:method?.bankAccount?.id;};
    const rows:Movement[]=[];
    const add=(bank:string|undefined,id:string,date:Date,amount:number,label:string)=>{if(bank)rows.push({id,bank,day:dateKey(date),paise:toPaise(amount),label});};
    data.expenses.forEach(row=>add(bankFor(row.paymentMethod.id),"expenses/"+row.id,row.date,-row.amount,row.description||"Expense"));
    data.investments.forEach(row=>add(bankFor(row.paymentMethod?.id),"investments/"+row.id,row.date,-row.amount,row.name||"Investment"));
    data.incomes.forEach(row=>add(row.bankAccount?.id,"incomes/"+row.id,row.date,row.amount,row.description||"Income"));
    data.creditCardPayments.forEach(row=>add(row.bankAccount.id,"creditCardPayments/"+row.id,row.date,-row.amount,"Card payment"));
    data.transfers.forEach(row=>{add(row.fromBankAccount.id,"out/"+row.id,row.date,-row.amount,"Transfer out");add(row.toBankAccount.id,"in/"+row.id,row.date,row.amount,"Transfer in");});
    data.adjustments.forEach(row=>add(row.bankAccount.id,"adjustments/"+row.id,row.date,row.amount,row.note||"Adjustment"));
    data.ious.forEach(row=>{
        const recovered=Math.max(0,toPaise(row.initialAmount)-toPaise(row.amountLeft)),bank=row.reportingBankId || bankFor(row.paymentMethod.id);
        if(recovered && bank) rows.push({bank,id:(row.reportingMethodId?"repayments/":"ious/")+row.id,day:row.reportingMethodId?dateKey(row.createdAt):row.createdMonthKey || dateKey(row.createdAt).slice(0,7),paise:recovered,label:row.reportingMethodId?"IOU repayment":"Legacy IOU recovery (month only)"});
    });
    return rows;
}
export function projection(opening:number,bank:string,today:string,end:string,actual:Movement[],planned:Movement[]){
    const ledger=actual.filter(row=>row.bank===bank);
    const ids=new Set(ledger.map(row=>row.id));
    const start=toPaise(opening)+ledger.filter(row=>row.day<=today).reduce((sum,row)=>sum+row.paise,0);
    const future=[...ledger.filter(row=>row.day>today),...planned.filter(row=>row.bank===bank && row.day>=today && !ids.has(row.id))].filter(row=>row.day<=end).sort((first,second)=>first.day.localeCompare(second.day));
    let closing=start,lowest=start,lowestDay=today;
    for(const day of new Set(future.map(row=>row.day))){closing+=future.filter(row=>row.day===day).reduce((sum,row)=>sum+row.paise,0);if(closing<lowest){lowest=closing;lowestDay=day;}}
    return {start,closing,lowest,lowestDay,rows:future};
}
