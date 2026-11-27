import { useState } from "react";
import { View } from "react-native";
import { Button, Text } from "react-native-paper";
import {
  collection,
  getDocsFromServer,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/services/firebase";
import { getCurrentUserId } from "@/services/firestore-helpers";
import { formatCurrency } from "@/utils/number";

type Row = { id: string; name: string; amount: string };
export default function BudgetCopy({
  month,
  method = false,
  rows,
  update,
}: {
  month: string;
  method?: boolean;
  rows: Row[];
  update: (id: string, amount: string) => void;
}) {
  const [values, setValues] = useState<Map<string, number>>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function preview() {
    setBusy(true);
    setError("");
    try {
      const [year, m] = month.split("-").map(Number);
      const previous =
        m === 1
          ? year - 1 + "-12"
          : year + "-" + String(m - 1).padStart(2, "0");
      const source = await getDocsFromServer(
        query(
          collection(
            db,
            "users",
            getCurrentUserId(),
            method ? "paymentChannelBudgets" : "budgets",
          ),
          where("monthKey", "==", previous),
        ),
      );
      const amounts = new Map<string, number>();
      for (const doc of source.docs) {
        const id = doc.get(method ? "paymentMethod" : "category")?.id,
          amount = doc.get("amount");
        if (amounts.has(id))
          throw new Error(
            "Duplicate limits in the previous month. Review those budgets first.",
          );
        if (Number.isFinite(amount) && amount > 0) amounts.set(id, amount);
      }
      setValues(amounts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cannot load budgets.");
    } finally {
      setBusy(false);
    }
  }
  const changes = rows.filter(
    (row) => values?.has(row.id) && Number(row.amount) !== values.get(row.id),
  );
  return (
    <View style={{ gap: 8 }}>
      <Button disabled={busy} onPress={preview}>
        Copy previous month
      </Button>
      {error && <Text accessibilityRole="alert">{error}</Text>}
      {values && (
        <>
          <Text variant="titleMedium">Review budget changes</Text>
          {changes.length === 0 && (
            <Text>No matching limits to add or replace.</Text>
          )}
          {changes.map((row) => (
            <Text key={row.id}>
              {row.name} ·{" "}
              {row.amount
                ? "Replace " + formatCurrency(Number(row.amount)) + " with"
                : "Add"}{" "}
              {formatCurrency(values.get(row.id)!)}
            </Text>
          ))}
          {!!changes.length && (
            <Button
              mode="outlined"
              onPress={() => {
                changes.forEach((row) =>
                  update(row.id, String(values.get(row.id))),
                );
                setValues(undefined);
              }}
            >
              Apply to draft
            </Button>
          )}
          <Button onPress={() => setValues(undefined)}>Close preview</Button>
        </>
      )}
    </View>
  );
}
