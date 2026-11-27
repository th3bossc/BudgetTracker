import { useState } from "react";
import { View } from "react-native";
import { collection, getDocsFromServer } from "firebase/firestore";
import { Button, Text } from "react-native-paper";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrency } from "@/utils/number";
type Item = {
  day: string;
  label?: string;
  key?: string;
  id?: string;
  amount?: number;
  paise?: number;
};
export default function SnapshotDetails({
  family,
  id,
  parts,
  legacy,
}: {
  family: "statements" | "reconciliations";
  id: string;
  parts?: number;
  legacy?: Item[] | string;
}) {
  const uid = useAuth().user?.uid;
  const [items, setItems] = useState<Item[]>(),
    [visible, setVisible] = useState(20),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open() {
    if (!uid) return;
    setBusy(true);
    setError("");
    try {
      if (parts === undefined) {
        setItems(
          typeof legacy === "string" ? JSON.parse(legacy) : legacy ?? [],
        );
        return;
      }
      const snap = await getDocsFromServer(
        collection(db, "users", uid, family, id, "parts"),
      );
      if (snap.size !== parts)
        throw new Error("The finalized snapshot is incomplete.");
      setItems(
        snap.docs
          .sort((a, b) => Number(a.id) - Number(b.id))
          .flatMap((row) => row.get("rows")),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Cannot load snapshot details.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View>
      <Button
        disabled={busy}
        onPress={() => (items ? setItems(undefined) : open())}
      >
        {items ? "Hide finalized entries" : "View finalized entries"}
      </Button>
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      {items?.slice(0, visible).map((r, i) => (
        <Text key={r.id ?? r.key ?? i}>
          {r.day} · {r.label ?? r.key ?? r.id} ·{" "}
          {formatCurrency((r.paise ?? r.amount ?? 0) / 100)}
        </Text>
      ))}
      {items?.length === 0 && <Text>No contributing entries.</Text>}
      {items && visible < items.length && (
        <Button onPress={() => setVisible(visible + 20)}>Show more</Button>
      )}
    </View>
  );
}
