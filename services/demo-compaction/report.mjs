import { families, unpack } from "./store.mjs";
import { toPaise, monthReport } from "../../utils/month-report.ts";
export const monthKey = date => new Date(date.valueOf()+19800000).toISOString().slice(0,7);
export function monthOf(timestamp) {
    const date = new Date(timestamp);
    if (!Number.isFinite(date.valueOf())) throw new Error("Unresolved date");
    return monthKey(date);
}
const idOf = document => document.name.split("/").at(-1);
const add = (map, id, amount) => {
    const next = (Object.hasOwn(map,id) ? map[id] : 0) + amount;
    if (!Number.isSafeInteger(next)) throw new Error("Unsafe aggregate");
    Object.defineProperty(map,id,{value:next,writable:true,enumerable:true,configurable:true});
};
export async function rawMonth(store, month) {
    const groups = await Promise.all(families.map(async collection => {
        const result = [];
        for (const document of await store.monthRows(collection,month)) {
            const data = unpack(document.fields);
            const dateMonth = monthOf(data.date);
            if (data.monthKey !== dateMonth) throw new Error("Audit required: inconsistent month key in " + collection);
            if (dateMonth === month) result.push({collection,id:idOf(document),fields:document.fields});
        }
        return result.sort((first,second)=>first.id < second.id ? -1 : first.id > second.id ? 1 : 0);
    }));
    return groups.flat();
}
export async function summarize(store,month,rows) {
    const config = async family => new Map((await store.list(family)).map(document=>[idOf(document),unpack(document.fields)]));
    const [methods,banks,categories,sources,types,ious,budgets,channelBudgets,repayments] = await Promise.all(
        ["paymentMethods","bankAccounts","expenseCategories","incomeSources","investmentTypes","ious","budgets","paymentChannelBudgets","repayments"].map(config));
    const totals = Object.fromEntries(families.map(name=>[name,{count:0,paise:0}]));
    const bankDelta = {}, cardDelta = {}, dimensions = [], expenses = new Map(), linkedExpenses = new Map();
    const names = new Map(), limits = new Map();
    const bankFlow={expenses:{},incomes:{},investments:{}};
    function requireRef(map,ref,kind) {
        const record = map.get(ref?.id);
        if (!record) throw new Error("Unresolved " + kind + " reference");
        names.set(kind+"/"+ref.id,ref.name ?? record.name ?? ref.id);
        return record;
    }
    for (const row of rows) {
        const data = unpack(row.fields), amount = toPaise(data.amount), family = row.collection;
        totals[family].count++;
        add(totals[family],"paise",amount);
        const dimension = family==="expenses"?data.category:family==="incomes"?data.source:data.type;
        requireRef(family==="expenses"?categories:family==="incomes"?sources:types,dimension,family);
        dimensions.push({family,paise:amount,dimension:dimension.id,method:data.paymentMethod?.id});
        if (family==="incomes" && data.bankAccount) {
            requireRef(banks,data.bankAccount,"bank"); add(bankDelta,data.bankAccount.id,amount);add(bankFlow.incomes,data.bankAccount.id,amount);
        } else if (family==="expenses" || data.paymentMethod) {
            const method = requireRef(methods,data.paymentMethod,"method");
            if (method.isCreditCard) {
                add(cardDelta,data.paymentMethod.id,amount);
                if (method.creditLimit!==undefined) limits.set("card/"+data.paymentMethod.id,toPaise(method.creditLimit));
            } else if (method.bankAccount) {
                requireRef(banks,method.bankAccount,"bank"); add(bankDelta,method.bankAccount.id,-amount);add(bankFlow[family],method.bankAccount.id,amount);
            }
        }
        if (family==="expenses") expenses.set(row.id,{category:dimension.id,method:data.paymentMethod.id});
    }
    const recoveryAtCutover={category:{},paymentMethod:{}};
    for (const iou of ious.values()) {
        const dimensions = expenses.get(iou.expense?.id);
        if (dimensions) linkedExpenses.set(iou.expense.id,dimensions);
        else if (iou.expenseMonthKey===month) throw new Error("Unresolved linked IOU expense");
        if((iou.createdMonthKey ?? iou.monthKey ?? (iou.createdAt && monthOf(iou.createdAt)))===month) {
            const amount=iou.legacyRecoveredPaise ?? Math.max(0,toPaise(iou.initialAmount??iou.amountLeft)-toPaise(iou.amountLeft));
            if(amount){
                let origin=dimensions;
                if(!origin){
                    const raw=await store.get("expenses",iou.expense.id);
                    if(raw){const data=unpack(raw.fields);origin={category:data.category?.id,method:data.paymentMethod?.id};}
                    else if(iou.expenseMonthKey){const prior=await store.get("monthlySummaries",iou.expenseMonthKey);origin=prior && unpack(prior.fields).report.linkedExpenses[iou.expense.id];}
                }
                if(!origin?.category || !origin.method)throw new Error("Unresolved legacy recovery attribution");
                add(recoveryAtCutover.category,origin.category,amount);add(recoveryAtCutover.paymentMethod,origin.method,amount);
            }
        }
    }
    for (const repayment of repayments.values()) if(repayment.monthKey===month){
        if(!repayment.category?.id || !repayment.originalMethod?.id || !Number.isSafeInteger(repayment.amountPaise))throw new Error("Unresolved dated repayment attribution");
        add(recoveryAtCutover.category,repayment.category.id,repayment.amountPaise);
        add(recoveryAtCutover.paymentMethod,repayment.originalMethod.id,repayment.amountPaise);
    }
    for (const budget of budgets.values()) if (budget.monthKey===month) limits.set("category/"+budget.category.id,toPaise(budget.amount));
    for (const budget of channelBudgets.values()) if (budget.monthKey===month) limits.set("method/"+budget.paymentMethod.id,toPaise(budget.amount));
    return {version:1,currency:"INR",month,totals,breakdown:monthReport(dimensions),bankFlow,bankDelta,cardDelta,recoveryAtCutover,names:Object.fromEntries(names),limits:Object.fromEntries(limits),linkedExpenses:Object.fromEntries(linkedExpenses)};
}

// Monthly contributions only: opening balances and retained movements are not compacted.
export async function readMonth(store,month) {
    const summary = await store.get("monthlySummaries",month);
    return summary ? unpack(summary.fields).report : summarize(store,month,await rawMonth(store,month));
}
