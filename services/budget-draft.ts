import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";

type BudgetEdit = {
  id: string;
  name: string;
  amount: string;
  initialAmount: string;
  budgetId?: string;
};
export async function saveBudgetDraft(
  month: string,
  method: boolean,
  rows: BudgetEdit[],
) {
  const changes = rows.filter(
    (row) => Number(row.initialAmount) !== Number(row.amount),
  );
  if (changes.length > 450)
    throw new Error("Save at most 450 changed limits at a time.");
  for (const row of changes)
    if (row.amount && !/^\d+(\.\d{1,2})?$/.test(row.amount.trim()))
      throw new Error("Enter a valid limit for " + row.name + ".");
  if (!changes.length) return;
  const family = method ? "paymentChannelBudgets" : "budgets",
    field = method ? "paymentMethod" : "category",
    uid = getCurrentUserId();
  const refs = changes.map((row) =>
    doc(db, "users", uid, family, row.budgetId ?? month + "_" + row.id),
  );
  await runTransaction(db, async (tx) => {
    const current = await Promise.all(refs.map((ref) => tx.get(ref)));
    changes.forEach((row, i) => {
      if (
        current[i].exists() !== Boolean(row.budgetId) ||
        Number(current[i].get("amount") ?? 0) !== Number(row.initialAmount)
      )
        throw new Error(
          row.name + " changed. Reopen budgets to review its latest limit.",
        );
      const amount = Number(row.amount);
      if (!amount) tx.delete(refs[i]);
      else if (current[i].exists()) tx.update(refs[i], { amount });
      else
        tx.set(refs[i], {
          monthKey: month,
          [field]: { id: row.id, name: row.name },
          amount,
          createdAt: serverTimestamp(),
        });
    });
  });
}
