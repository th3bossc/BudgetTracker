import { doc, getDocFromServer } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, Text } from "react-native-paper";
import {
  backfillClosing,
  cancelBackfill,
} from "@/services/account-checkpoints";
export default function ClosingMaintenance() {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const uid = useAuth().user?.uid,
    [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    setEnabled(false);
    if (uid)
      getDocFromServer(doc(db, "releaseConfig", "maintenance"))
        .then((row) => {
          if (live) setEnabled(row.get("checkpoints") === true);
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);
  if (!enabled) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text variant="titleMedium">Account closing balances</Text>
      <Text>
        Audit history and build monthly balances for faster account loading.
        Ledger edits pause during the rebuild.
      </Text>
      <Button
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await backfillClosing(setMessage);
            setMessage("Monthly closing balances are ready.");
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Could not rebuild.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Build or resume balances
      </Button>
      <Button
        disabled={busy}
        onPress={async () => {
          try {
            await cancelBackfill();
            setMessage("Rebuild stopped.");
          } catch (e) {
            setMessage(String(e));
          }
        }}
      >
        Release interrupted rebuild
      </Button>
      {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
    </View>
  );
}
