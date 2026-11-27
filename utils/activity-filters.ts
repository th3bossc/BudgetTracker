export const defaultFilters = {
    category: "",
    method: "",
    source: "",
    investment: "",
    bank: "",
    status: "",
    min: "",
    max: "",
    from: "",
    to: "",
    sort: "newest",
};
export type ActivityFilters = typeof defaultFilters;
type Ref = { id?: string };
type FilterRecord = {
    category?: Ref;
    paymentMethod?: Ref;
    originalMethod?: Ref;
    source?: Ref;
    type?: Ref;
    bankAccount?: Ref;
    fromBankAccount?: Ref;
    toBankAccount?: Ref;
    destination?: string;
    destinationId?: string;
    isPaid?: boolean;
    amount?: number;
    amountPaise?: number;
    amountLeft?: number;
};
export function entryAmount(data: FilterRecord) {
    return data.amountPaise != null
        ? data.amountPaise / 100
        : data.amount ?? data.amountLeft ?? 0;
}

export function matchesActivity(
    f: ActivityFilters,
    data: FilterRecord,
    day: string,
    fundedBank?: string,
) {
    const amount = Math.abs(entryAmount(data));
    const banks = [
        data.bankAccount?.id,
        data.fromBankAccount?.id,
        data.toBankAccount?.id,
        fundedBank,
        data.destination === "bankAccounts" ? data.destinationId : undefined,
    ];
    return (
        (!f.category || data.category?.id === f.category) &&
        (!f.method ||
            (data.paymentMethod?.id ?? data.originalMethod?.id) === f.method) &&
        (!f.source || data.source?.id === f.source) &&
        (!f.investment || data.type?.id === f.investment) &&
        (!f.bank || banks.includes(f.bank)) &&
        (!f.status ||
            f.status ===
                (data.isPaid || data.amountLeft === 0 ? "paid" : "open")) &&
        (!f.min || amount >= Number(f.min)) &&
        (!f.max || amount <= Number(f.max)) &&
        (!f.from || day >= f.from) &&
        (!f.to || day <= f.to)
    );
}

export function filterError(f: ActivityFilters, month: string) {
    const money = /^\d+(\.\d{1,2})?$/;
    if ([f.min, f.max].some((v) => v && !money.test(v)))
        return "Enter a positive amount or zero, with up to two decimal places.";
    if (f.min && f.max && Number(f.min) > Number(f.max))
        return "Minimum exceeds maximum.";
    for (const day of [f.from, f.to].filter(Boolean)) {
        const stamp = Date.parse(day + "T00:00:00Z");
        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
            !Number.isFinite(stamp) ||
            new Date(stamp).toISOString().slice(0, 10) !== day ||
            day.slice(0, 7) !== month
        )
            return "Enter a valid date in the selected month (YYYY-MM-DD).";
    }
    return f.from && f.to && f.from > f.to
        ? "Start date must precede end date."
        : "";
}
