import type { Movement } from "./bank-ledger";

export interface ArchiveReport {
    month:string;
    totals:Record<"expenses"|"incomes"|"investments",{count:number;paise:number}>;
    breakdown:Record<"category"|"paymentMethod"|"source"|"investmentType",Record<string,number>>;
    linkedExpenses:Record<string,{category:string;method:string}>;
    limits:Record<string,number>;
    names:Record<string,string>;
    bankDelta:Record<string,number>;
    cardDelta:Record<string,number>;
    bankFlow:Record<"expenses"|"investments"|"incomes",Record<string,number>>;
}
export function rawOnly<Row extends {monthKey:string}>(rows:Row[],reports:ReadonlyMap<string,ArchiveReport>) {
    return rows.filter(row=>!reports.has(row.monthKey));
}
export function archivedBankMovements(reports:Iterable<ArchiveReport>):Movement[] {
    return Array.from(reports).flatMap(report=>Object.entries(report.bankDelta).map(([bank,paise])=>({
        bank,paise,day:report.month,id:"monthlySummaries/"+report.month+"/"+bank,label:"Compacted month (removed transactions only)"
    })));
}
export function archivedCardCharges(reports:Iterable<ArchiveReport>,card:string) {
    let paise=0;for(const report of reports)paise+=report.cardDelta[card]??0;
    return paise/100;
}
