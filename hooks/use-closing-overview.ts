import { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  onSnapshotsInSync,
  query,
  where,
  type DocumentData,
} from "firebase/firestore";
import { db } from "@/services/firebase";
import {
  shiftMonth,
  startOfMonth,
  type CheckpointState,
} from "@/services/account-checkpoints";
import {
  addMovement,
  ledgerFamilies,
  type Method,
} from "@/utils/account-closing";
import { toPaise } from "@/utils/month-report";

type NamedBalance = { id: string; name: string; balance: number };
export type Overview = { banks: NamedBalance[]; cards: NamedBalance[] };
export function useClosingOverview(
  uid: string | undefined,
  state: CheckpointState,
) {
  const key = uid + "/" + state.generation + "/" + state.next;
  const [result, setResult] = useState<{
    key: string;
    value?: Overview;
    error?: string;
  }>();
  useEffect(() => {
    if (!uid) return;
    const start = startOfMonth(shiftMonth(state.through, 1)),
      collections = [...ledgerFamilies, "bankAccounts", "paymentMethods"];
    const latest = new Map<string, (DocumentData & { id: string })[]>();
    let dirty = true,
      failed = false;
    const stops = collections.map((family) => {
      const ref = collection(db, "users", uid, family);
      const q =
        family === "bankAccounts" || family === "paymentMethods"
          ? ref
          : query(
              ref,
              where(family === "ious" ? "createdAt" : "date", ">=", start),
            );
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
            latest.delete(family);
          } else
            latest.set(
              family,
              snap.docs.map((row) => ({ ...row.data(), id: row.id })),
            );
          dirty = true;
        },
        (error) => {
          failed = true;
          setResult({ key, error: error.message });
        },
      );
    });
    const sync = onSnapshotsInSync(db, () => {
      if (!dirty || failed) return;
      dirty = false;
      if (latest.size !== collections.length) {
        setResult({ key });
        return;
      }
      try {
        const closing = {
          card: { ...state.closing.card },
          bank: { ...state.closing.bank },
        };
        const methods = new Map(
          latest.get("paymentMethods")!.map((m) => [m.id, m as Method]),
        );
        const active = new Set<string>(),
          today = new Date();
        const month = new Date(+today + 19800000).toISOString().slice(0, 7),
          day = new Date(+today + 19800000).toISOString().slice(0, 10);
        for (const family of ledgerFamilies)
          for (const row of latest.get(family)!) {
            const date = row[family === "ious" ? "createdAt" : "date"].toDate();
            const local = new Date(+date + 19800000).toISOString().slice(0, 10);
            addMovement(closing, family, row, methods, local <= day);
            if (local.startsWith(month))
              active.add(
                family === "repayments"
                  ? row.destinationId
                  : row.paymentMethod?.id,
              );
          }
        const banks = latest
          .get("bankAccounts")!
          .map((b) => ({
            id: b.id,
            name: b.name,
            balance:
              (toPaise(b.openingBalance ?? 0) + (closing.bank[b.id] ?? 0)) /
              100,
          }));
        const cards = latest
          .get("paymentMethods")!
          .filter((m) => m.isCreditCard && (!m.isArchived || active.has(m.id)))
          .map((m) => ({
            id: m.id,
            name: m.name,
            balance: (closing.card[m.id] ?? 0) / 100,
          }));
        setResult({ key, value: { banks, cards } });
      } catch (e) {
        setResult({
          key,
          error:
            e instanceof Error
              ? e.message
              : "Could not verify account balances.",
        });
      }
    });
    return () => {
      sync();
      stops.forEach((stop) => stop());
    };
  }, [uid, key, state]);
  return result?.key === key ? result : undefined;
}
