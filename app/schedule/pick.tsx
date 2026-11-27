import { useEffect, useState } from "react";
import { router } from "expo-router";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  Button,
  List,
  SegmentedButtons,
  Text,
  TextInput,
} from "react-native-paper";
import LedgerScreen from "@/components/common/ledger-screen";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import type { TemplateKind } from "@/services/schedules";
import { getMonthKey } from "@/utils/date";
import { formatCurrency } from "@/utils/number";

export default function PickTemplate() {
  const uid = useAuth().user?.uid;
  const [kind, setKind] = useState<TemplateKind>("expenses"),
    [month, setMonth] = useState(getMonthKey(new Date()));
  const [result, setResult] = useState<{
    key: string;
    rows: { id: string; title: string; amount: number; day: Date }[];
    error?: string;
  }>();
  const key = JSON.stringify([uid, month, kind]),
    valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  useEffect(() => {
    if (!uid || !valid) return;
    const [y, m] = month.split("-").map(Number);
    return onSnapshot(
      query(
        collection(db, "users", uid, kind),
        where("date", ">=", new Date(y, m - 1, 1)),
        where("date", "<", new Date(y, m, 1)),
      ),
      (snap) => {
        const rows = snap.docs
          .map((row) => ({
            id: row.id,
            title:
              row.get("description") ||
              row.get("category")?.name ||
              row.get("source")?.name ||
              "Card payment",
            amount: row.get("amount"),
            day: row.get("date").toDate() as Date,
          }))
          .reverse();
        setResult({ key, rows });
      },
      () => setResult({ key, rows: [], error: "Could not load entries." }),
    );
  }, [key, uid, valid, month, kind]);
  return (
    <LedgerScreen
      title="Choose an entry"
      action={<Button onPress={() => router.back()}>Back</Button>}
    >
      <TextInput
        label="Month (YYYY-MM)"
        value={month}
        onChangeText={setMonth}
      />
      <SegmentedButtons
        value={kind}
        onValueChange={(v) => setKind(v as TemplateKind)}
        buttons={[
          { value: "expenses", label: "Expense" },
          { value: "incomes", label: "Income" },
          { value: "creditCardPayments", label: "Card payment" },
        ]}
      />
      {!valid ? (
        <Text>Enter a month as YYYY-MM.</Text>
      ) : result?.key !== key ? (
        <Text>Loading entries…</Text>
      ) : result.error ? (
        <Text accessibilityRole="alert">{result.error}</Text>
      ) : !result.rows.length ? (
        <Text>
          No entries for this type and month. Choose another month or type.
        </Text>
      ) : (
        result.rows.map((row) => (
          <List.Item
            key={row.id}
            title={row.title}
            description={
              row.day.toLocaleDateString() + " · " + formatCurrency(row.amount)
            }
            onPress={() =>
              router.replace({
                pathname: "/schedule/create",
                params: { kind, id: row.id },
              })
            }
          />
        ))
      )}
    </LedgerScreen>
  );
}
