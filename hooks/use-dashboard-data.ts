import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, where, type Unsubscribe } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "./use-auth";

export interface DashboardSummary {
    income: number; expense: number; investment: number; expenseYetToGetBack: number; netSavings: number; cashflow: number;
}

const families = ["expenses", "incomes", "investments", "ious", "repayments"] as const;
type Family = typeof families[number];
type Row = { id: string; title: string; amount: number; time: number; family: Family };
type Part = { total: number; recent: Row[]; cached: boolean };
type Result = { parts: Partial<Record<Family, Part>>; compacted?: boolean; error?: string };
type Listener = (result: Result) => void;
const active = new Map<string, { listeners: Set<Listener>; state: Result; stop: () => void }>();

function subscribe(uid: string, month: string, listener: Listener) {
    const key = uid + "/" + month;
    let entry = active.get(key);
    if (!entry) {
        const [year, number] = month.split("-").map(Number);
        const shared = { listeners: new Set<Listener>(), state: { parts: {} } as Result, stop: () => {} };
        const emit = () => shared.listeners.forEach(notify => notify(shared.state));
        const listen = (family: Family) => {
            const field = family === "ious" ? "createdAt" : "date";
            const scoped = query(collection(db, "users", uid, family), where(field, ">=", new Date(year, number - 1, 1)), where(field, "<", new Date(year, number, 1)), orderBy(field, "desc"));
            return onSnapshot(scoped, { includeMetadataChanges: true }, snapshot => {
                let total = 0;
                const recent: Row[] = [];
                for (const row of snapshot.docs) {
                    const data = row.data();
                    const amount = family === "ious" ? data.legacyRecoveredPaise ?? Math.max(0, Math.round((data.initialAmount ?? data.amountLeft) * 100) - Math.round(data.amountLeft * 100)) : family === "repayments" ? data.amountPaise ?? Math.round(data.amount * 100) : Math.round(data.amount * 100);
                    if (!Number.isSafeInteger(amount)) {
                        shared.state = { ...shared.state, error: "An entry has an invalid amount. Review it in Activity." };
                        emit();
                        return;
                    }
                    total += amount;
                    if (family !== "ious" && family !== "repayments" && recent.length < 5) recent.push({ family, id: row.id, title: data.description || data.name || data.category?.name || data.source?.name || family, amount, time: data[field].toMillis() });
                }
                shared.state = { ...shared.state, parts: { ...shared.state.parts, [family]: { total, recent, cached: snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites } } };
                emit();
            }, error => { shared.state = { ...shared.state, error: error.message }; emit(); });
        };
        const raw = ["expenses","incomes","investments"] as const;
        const stops = [listen("ious"),listen("repayments")];
        let rawStops: Unsubscribe[] = [];
        const now = new Date();
        const eligible = new Date(year,number-1,1) < new Date(now.getFullYear(),now.getMonth()-5,1);
        const listenRaw = () => { if (!rawStops.length) rawStops = raw.map(listen); };
        if (!eligible) listenRaw();
        else stops.push(onSnapshot(doc(db,"users",uid,"monthlySummaries",month),{includeMetadataChanges:true},snapshot=>{
            const report=snapshot.get("report");
            if (snapshot.exists()) {
                rawStops.forEach(stop=>stop()); rawStops=[];
                if(report?.version!==1 || report.currency!=="INR" || report.month!==month || !raw.every(family=>Number.isSafeInteger(report.totals?.[family]?.paise))){
                    shared.state={...shared.state,error:"Unsupported or incomplete monthly summary."};emit();return;
                }
                const parts={...shared.state.parts};
                for(const family of raw) parts[family]={total:report.totals[family].paise,recent:[],cached:snapshot.metadata.fromCache};
                shared.state={...shared.state,parts,compacted:true};emit();
            } else if (!snapshot.metadata.fromCache) {
                if(shared.state.compacted){
                    const parts={...shared.state.parts};for(const family of raw)delete parts[family];
                    shared.state={...shared.state,parts,compacted:false};emit();
                }
                listenRaw();
            } else if (!shared.state.compacted) listenRaw();
        },error=>{shared.state={...shared.state,error:error.message};emit();}));
        shared.stop = () => [...stops,...rawStops].forEach(stop => stop());
        active.set(key, shared);
        entry = shared;
    }
    const current = entry;
    current.listeners.add(listener);
    listener(current.state);
    return () => {
        current.listeners.delete(listener);
        if (!current.listeners.size) { current.stop(); active.delete(key); }
    };
}

export function useDashboardData(month: string) {
    const uid = useAuth().user?.uid;
    const key = uid + "/" + month;
    const [snapshot, setSnapshot] = useState<{key: string; result: Result}>();
    useEffect(() => uid ? subscribe(uid, month, result => setSnapshot({ key, result })) : undefined, [uid, key, month]);
    const result = snapshot?.key === key ? snapshot.result : undefined;
    const parts = Object.values(result?.parts ?? {});
    return { loading: parts.length < families.length, compacted: result?.compacted, error: result?.error, cached: parts.some(part => part.cached),
        gross: result?.parts.expenses?.total ?? 0, recovery: (result?.parts.ious?.total ?? 0) + (result?.parts.repayments?.total ?? 0),
        income: result?.parts.incomes?.total ?? 0, investment: result?.parts.investments?.total ?? 0,
        recent: parts.flatMap(part => part.recent).sort((first, second) => second.time - first.time).slice(0, 5) };
}
