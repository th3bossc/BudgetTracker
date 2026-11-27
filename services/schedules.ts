import { invalidateClosing } from "./account-checkpoints";
import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";
import { localDate, type Cadence } from "@/utils/schedules";
import { dateKey } from "@/utils/reminders";
import { commitOccurrence } from "./occurrence-transaction";
export const templateKinds = [
  "expenses",
  "incomes",
  "creditCardPayments",
] as const;
export type TemplateKind = (typeof templateKinds)[number];
export type Schedule = {
  id: string;
  kind: TemplateKind;
  title: string;
  next: string;
  cadence: Cadence;
  anchorDay: number;
  revision?: number;
  template: { amount: number; description: string; [key: string]: unknown };
};
export async function loadTemplate(kind: TemplateKind, sourceId: string) {
  if (!templateKinds.includes(kind))
    throw new Error("Choose an expense, income or card payment.");
  const source = await getDocFromServer(
    doc(db, "users", getCurrentUserId(), kind, sourceId),
  );
  if (!source.exists()) throw new Error("The selected entry no longer exists.");
  const raw = source.data();
  const template: Schedule["template"] = {
    amount: raw.amount,
    description:
      raw.description ||
      raw.category?.name ||
      raw.source?.name ||
      "Card payment",
  };
  for (const field of kind === "expenses"
    ? ["category", "paymentMethod"]
    : kind === "incomes"
    ? ["source", "bankAccount"]
    : ["bankAccount", "paymentMethod"]) {
    if (raw[field]?.id) template[field] = raw[field];
    else if (kind !== "incomes" || field !== "bankAccount")
      throw new Error("Original entry has incomplete references.");
  }
  return template;
}
export async function loadSchedule(id: string) {
  const row = await getDocFromServer(
    doc(db, "users", getCurrentUserId(), "schedules", id),
  );
  if (!row.exists()) throw new Error("Schedule no longer exists.");
  return { ...row.data(), id } as Schedule;
}
export async function saveSchedule(
  kind: TemplateKind,
  template: Schedule["template"],
  first: string,
  cadence: Cadence,
  original?: Schedule,
) {
  const uid = getCurrentUserId(),
    firstDate = localDate(first);
  if (first < dateKey(new Date()))
    throw new Error("Choose today or a future date.");
  if (
    !Number.isFinite(template.amount) ||
    template.amount <= 0 ||
    !Number.isSafeInteger(Math.round(template.amount * 100))
  )
    throw new Error("Enter a positive amount.");
  const data = {
    kind,
    title: template.description,
    cadence,
    anchorDay: original?.next === first && original.cadence === cadence ? original.anchorDay : firstDate.getDate(),
    next: first,
    template,
  };
  if (!original) {
    await addDoc(collection(db, "users", uid, "schedules"), {
      ...data,
      revision: 1,
      createdAt: serverTimestamp(),
    });
    return;
  }
  const ref = doc(db, "users", uid, "schedules", original.id);
  await runTransaction(db, async (tx) => {
    const current = await tx.get(ref);
    if (
      !current.exists() ||
      current.get("next") !== original.next ||
      (current.get("revision") ?? 0) !== (original.revision ?? 0)
    )
      throw new Error("This schedule changed. Reopen it before editing.");
    if (
      first !== original.next &&
      (
        await tx.get(
          doc(
            db,
            "users",
            uid,
            "occurrenceStatements",
            original.id + "_" + original.next,
          ),
        )
      ).exists()
    )
      throw new Error(
        "Resolve the linked statement payment before moving its date.",
      );
    tx.update(ref, { ...data, revision: (original.revision ?? 0) + 1 });
  });
}
export function watchAgenda(
  uid: string,
  today: string,
  compact: boolean,
  next: (rows: Schedule[]) => void,
  fail: (error: Error) => void,
) {
  const horizon = localDate(today);
  horizon.setDate(horizon.getDate() + 30);
  return onSnapshot(
    query(
      collection(db, "users", uid, "schedules"),
      ...(compact ? [where("next", ">=", today)] : []),
      where("next", "<=", dateKey(horizon)),
      orderBy("next"),
      ...(compact ? [limit(3)] : []),
    ),
    (snap) =>
      next(snap.docs.map((row) => ({ ...row.data(), id: row.id }) as Schedule)),
    fail,
  );
}
export async function resolveOccurrence(
  item: Schedule,
  action: "record" | "skip",
) {
  if (action === "record")
    await invalidateClosing(getCurrentUserId(), localDate(item.next));
  return commitOccurrence(db, getCurrentUserId(), item, action);
}
