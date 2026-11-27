import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  runTransaction,
  where,
  Timestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";
import {
  addClosing,
  addMovement,
  blankClosing,
  ledgerFamilies,
  type Closing,
  type Method,
} from "@/utils/account-closing";
export function monthInIndia(date: Date) {
  return new Date(+date + 19800000).toISOString().slice(0, 7);
}
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export function startOfMonth(month: string) {
  return Timestamp.fromDate(new Date(month + "-01T00:00:00+05:30"));
}
export const checkpointRef = (uid: string) =>
  doc(db, "users", uid, "accountMaintenance", "state");
const familyRef = (uid: string, name: string) =>
  collection(db, "users", uid, name);
export type CheckpointState = {
  phase: "building" | "ready" | "dirty";
  generation: string;
  next: string;
  through: string;
  closing: Closing;
};

export async function invalidateClosing(uid: string, date?: Date, original?:{family:string;id:string}) {
  const state = checkpointRef(uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(state);
    if (!snap.exists()) return;
    const s = snap.data() as CheckpointState;
    if (s.phase === "building")
      throw new Error(
        "Finish or cancel the account balance rebuild in Data & storage.",
      );
    if(s.phase!=="ready")return;
    let earliest=date;
    if(original){
      const row=await tx.get(doc(db,"users",uid,original.family,original.id));
      const prior=row.get(original.family==="ious"?"createdAt":"date")?.toDate?.();
      if(prior && (!earliest || prior<earliest))earliest=prior;
    }
    if(!earliest || monthInIndia(earliest)<=s.through)tx.update(state,{phase:"dirty"});
  });
}
export async function cancelBackfill() {
  const state = checkpointRef(getCurrentUserId());
  await runTransaction(db, async (tx) => {
    if ((await tx.get(state)).get("phase") === "building")
      tx.update(state, { phase: "dirty" });
  });
}
export async function backfillClosing(report: (text: string) => void) {
  const uid = getCurrentUserId(),
    ref = checkpointRef(uid),
    through = shiftMonth(monthInIndia(new Date()), -1);
  const generation = doc(familyRef(uid, "closingMonths")).id;
  await runTransaction(db, async (tx) => {
    const prior = await tx.get(ref);
    if (prior.get("phase") === "building") return;
    tx.set(ref, {
      phase: "building",
      generation,
      next: "audit",
      through,
      closing: blankClosing(),
    });
  });
  const methodDocs = await getDocsFromServer(familyRef(uid, "paymentMethods"));
  const methods = new Map(
    methodDocs.docs.map((d) => [d.id, { ...d.data(), id: d.id } as Method]),
  );
  const banks = new Set(
    (await getDocsFromServer(familyRef(uid, "bankAccounts"))).docs.map(
      (d) => d.id,
    ),
  );
  while (true) {
    const snap = await getDocFromServer(ref),
      s = snap.data() as CheckpointState;
    if (s.phase !== "building") return;
    const closing = s.closing;
    let next: string;
    if (s.next === "audit") {
      report("Checking ledger dates and account references…");
      next = s.through;
      const dimensions=new Map<string,Set<string>>();
      for(const family of ["expenseCategories","incomeSources","investmentTypes"]){
        const docs=await getDocsFromServer(familyRef(uid,family));dimensions.set(family,new Set(docs.docs.map(row=>row.id)));
      }
      for (const family of ledgerFamilies) {
        const data = await getDocsFromServer(familyRef(uid, family));
        for (const row of data.docs) {
          const raw = row.data(),
            date = raw[family === "ious" ? "createdAt" : "date"]?.toDate?.();
          try {
            if (!date) throw new Error("Missing date.");
            const key = monthInIndia(date);
            if (
              (family === "ious"
                ? raw.createdMonthKey ?? raw.monthKey
                : raw.monthKey) &&
              (family === "ious"
                ? raw.createdMonthKey ?? raw.monthKey
                : raw.monthKey) !== key
            )
              throw new Error("Date and month disagree.");
            if(family==="expenses"&&!dimensions.get("expenseCategories")?.has(raw.category?.id))throw new Error("Missing expense category.");
            if(family==="incomes"&&!dimensions.get("incomeSources")?.has(raw.source?.id))throw new Error("Missing income source.");
            if(family==="investments"&&!dimensions.get("investmentTypes")?.has(raw.type?.id))throw new Error("Missing investment type.");
            const impact = blankClosing();
            addMovement(impact, family, raw, methods);
            for (const id of Object.keys(impact.bank))
              if (!banks.has(id)) throw new Error("Missing bank " + id);
            for (const id of Object.keys(impact.card))
              if (!methods.get(id)?.isCreditCard)
                throw new Error("Missing card " + id);
            if (key < next) next = key;
          } catch (e) {
            throw new Error(
              family +
                "/" +
                row.id +
                " · " +
                (e instanceof Error ? e.message : "Invalid entry"),
            );
          }
        }
      }
      const summaries = await getDocsFromServer(
        familyRef(uid, "monthlySummaries"),
      );
      summaries.forEach((row) => {
        if (row.id < next) next = row.id;
      });
    } else {
      report("Building closing balances for " + s.next + "…");
      const summary = await getDocFromServer(
          doc(db, "users", uid, "monthlySummaries", s.next),
        ),
        archived = summary.get("report");
      if (archived) {
        for (const [id, n] of Object.entries(archived.bankDelta))
          addClosing(closing.bank, id, Number(n));
        for (const [id, n] of Object.entries(archived.cardDelta))
          addClosing(closing.card, id, Number(n));
      }
      next = shiftMonth(s.next, 1);
      for (const family of ledgerFamilies) {
        if (archived && ["expenses", "investments", "incomes"].includes(family))
          continue;
        const field = family === "ious" ? "createdAt" : "date";
        const rows = await getDocsFromServer(
          query(
            familyRef(uid, family),
            where(field, ">=", startOfMonth(s.next)),
            where(field, "<", startOfMonth(next)),
          ),
        );
        for (const row of rows.docs)
          addMovement(closing, family, row.data(), methods);
      }
    }
    await runTransaction(db, async (tx) => {
      const live = await tx.get(ref);
      if (
        live.get("generation") !== s.generation ||
        live.get("phase") !== "building"
      )
        throw new Error("Rebuild was cancelled or replaced.");
      if (live.get("next") !== s.next) return;
      if (s.next !== "audit")
        tx.set(doc(db, "users", uid, "closingMonths", s.next), {
          generation: s.generation,
          closing,
        });
      tx.update(ref, {
        closing,
        next,
        phase: next > s.through ? "ready" : "building",
      });
    });
  }
}
