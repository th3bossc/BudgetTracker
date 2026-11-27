import { useEffect, useState } from "react";
import { Button, SegmentedButtons, Text, TextInput } from "react-native-paper";
import { router, useLocalSearchParams } from "expo-router";
import LedgerScreen from "@/components/common/ledger-screen";
import {
  loadSchedule,
  loadTemplate,
  saveSchedule,
  type TemplateKind,
  type Schedule,
} from "@/services/schedules";
import { dateKey } from "@/utils/reminders";
import type { Cadence } from "@/utils/schedules";

export default function CreateSchedule() {
  const { kind, id, scheduleId } = useLocalSearchParams<{
    kind: TemplateKind;
    id: string;
    scheduleId?: string;
  }>();
  const [original, setOriginal] = useState<Schedule>(),
    [template, setTemplate] = useState<Schedule["template"]>();
  const [first, setFirst] = useState(dateKey(new Date())),
    [cadence, setCadence] = useState<Cadence>("monthly");
  const [amount, setAmount] = useState(""),
    [description, setDescription] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    async function load() {
      const schedule = scheduleId ? await loadSchedule(scheduleId) : undefined;
      const entry = schedule?.template ?? (await loadTemplate(kind, id));
      if (!live) return;
      if (schedule) {
        setOriginal(schedule);
        setFirst(schedule.next);
        setCadence(schedule.cadence);
      }
      setTemplate(entry);
      setAmount(String(entry.amount));
      setDescription(entry.description);
    }
    setTemplate(undefined);
    setError("");
    load().catch((e) => {
      if (live) setError(e.message);
    });
    return () => {
      live = false;
    };
  }, [kind, id, scheduleId]);
  async function save() {
    if (!template || busy) return;
    setBusy(true);
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()))
        throw new Error(
          "Enter the amount in rupees with up to two decimal places.",
        );
      if (!description.trim()) throw new Error("Enter a description.");
      await saveSchedule(
        original?.kind ?? kind,
        {
          ...template,
          amount: Number(amount),
          description: description.trim(),
        },
        first,
        cadence,
        original,
      );
      if(router.canGoBack())router.back();else router.replace("/plan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save schedule.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <LedgerScreen
      title={scheduleId ? "Edit future occurrences" : "Schedule repeat"}
      action={<Button onPress={() => router.back()}>Back</Button>}
    >
      <Text>Review each occurrence in Plan before recording it.</Text>
      <TextInput
        label="Description"
        value={description}
        onChangeText={setDescription}
      />
      <TextInput
        label="Amount (₹)"
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
      />
      <TextInput
        label="First due date (YYYY-MM-DD)"
        value={first}
        onChangeText={setFirst}
      />
      <SegmentedButtons
        value={cadence}
        onValueChange={(value) => setCadence(value as Cadence)}
        buttons={[
          { value: "weekly", label: "Weekly" },
          { value: "monthly", label: "Monthly" },
        ]}
      />
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <Button mode="contained" disabled={busy || !template} onPress={save}>
        {scheduleId ? "Save future occurrences" : "Create schedule"}
      </Button>
    </LedgerScreen>
  );
}
