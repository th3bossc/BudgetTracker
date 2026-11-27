export function toPaise(value: number) {
    if (!Number.isFinite(value)) throw new Error("Invalid ledger amount.");
    const paise = Math.round(value * 100);
    if (!Number.isSafeInteger(paise)) throw new Error("Amount exceeds safe reporting range.");
    return paise;
}
export type ReportRow = { family: "expenses" | "incomes" | "investments"; paise: number; dimension: string; method?: string };
export function monthReport(rows: ReportRow[]) {
    const category = new Map<string,number>(), source = new Map<string,number>(), investmentType = new Map<string,number>(), paymentMethod = new Map<string,number>();
    const add = (map: Map<string,number>, key: string, value: number) => map.set(key,(map.get(key)??0)+value);
    for (const row of rows) {
        add(row.family==="expenses"?category:row.family==="incomes"?source:investmentType,row.dimension,row.paise);
        if(row.family==="expenses") add(paymentMethod,row.method || "(unassigned)",row.paise);
    }
    return {category:Object.fromEntries(category),source:Object.fromEntries(source),investmentType:Object.fromEntries(investmentType),paymentMethod:Object.fromEntries(paymentMethod)};
}
