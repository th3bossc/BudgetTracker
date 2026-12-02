import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Dialog, Portal, Switch, Text, TextInput } from "react-native-paper";
import {
  defaultFilters,
  filterError,
  type ActivityFilters,
} from "@/utils/activity-filters";
import { generateMonthOptions } from "@/utils/month-utils";
import type { FinanceFilterData } from "@/hooks/use-finance-config";
type Option = { label: string; value: string };
type Choice = {
  label: string;
  value: string;
  options: Option[];
  onSelect: (value: string) => void;
};
function ChoiceField({
  open,
  ...choice
}: Choice & { open: (c: Choice) => void }) {
  const selected = choice.options.find(
    (option) => option.value === choice.value,
  );
  return (
    <View>
      <Text variant="labelMedium" style={{ margin: 8 }}>{choice.label}</Text>
      <Button
        mode="outlined"
        icon="chevron-down"
        accessibilityLabel={choice.label}
        onPress={() => open(choice)}
      >
        {selected?.label ?? "Any"}
      </Button>
    </View>
  );
}

type Props = {
  month: string;
  kind: string;
  filters: ActivityFilters;
  config: FinanceFilterData;
  types: { label: string; value: string }[];
  onClose: () => void;
  onApply: (month: string, kind: string, filters: ActivityFilters) => void;
};
type ListFilterKey = Exclude<keyof ActivityFilters, "showPaid">;
export default function Filters(props: Props) {
  const [month, setMonth] = useState(props.month),
    [kind, setKind] = useState(props.kind);
  const [f, setFilters] = useState(props.filters),
    [error, setError] = useState("");
  const [choosing, setChoosing] = useState<Choice | null>(null);
  function set(key: ListFilterKey, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setError("");
  }
  function list(
    label: string,
    key: ListFilterKey,
    rows: { id: string; name: string; isArchived?: boolean }[],
  ) {
    return (
      <ChoiceField
        open={setChoosing}
        label={label}
        value={f[key] || "*"}
        options={[
          { label: "Any", value: "*" },
          ...rows.map((r) => ({
            value: r.id,
            label: r.name + (r.isArchived ? " (archived)" : ""),
          })),
        ]}
        onSelect={(v) => set(key, v === "*" ? "" : v ?? "")}
      />
    );
  }
  return (
    <Portal>
      <Dialog
        visible
        onDismiss={props.onClose}
        style={{
          width: "92%",
          maxWidth: 520,
          maxHeight: "90%",
          alignSelf: "center",
        }}
      >
        <Dialog.Title>{choosing?.label ?? "Filter activity"}</Dialog.Title>
        <Dialog.ScrollArea style={{ paddingHorizontal: 0, flexShrink: 1 }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 20, gap: 14 }}
          >
            {choosing ? (
              choosing.options.map((option) => (
                <Button
                  key={option.value}
                  accessibilityLabel={option.label}
                  mode={
                    choosing.value === option.value ? "contained-tonal" : "text"
                  }
                  onPress={() => {
                    choosing.onSelect(option.value);
                    setChoosing(null);
                  }}
                >
                  {option.label}
                </Button>
              ))
            ) : (
              <>
                <ChoiceField
                  open={setChoosing}
                  label="Month"
                  value={month}
                  options={generateMonthOptions(24)}
                  onSelect={(v) => {
                    if (v) {
                      setMonth(v);
                      setFilters((prev) => ({ ...prev, from: "", to: "" }));
                    }
                  }}
                />
                <ChoiceField
                  open={setChoosing}
                  label="Entry type"
                  value={kind || "*"}
                  options={[{ label: "All types", value: "*" }, ...props.types]}
                  onSelect={(v) => {
                    setKind(v === "*" ? "" : v ?? "");
                    setFilters((prev) => ({
                      ...defaultFilters,
                      min: prev.min,
                      max: prev.max,
                      from: prev.from,
                      to: prev.to,
                      sort: prev.sort,
                    }));
                  }}
                />
                {kind === "expenses" &&
                  list("Expense category", "category", props.config.categories)}
                {[
                  "expenses",
                  "investments",
                  "creditCardPayments",
                  "ious",
                ].includes(kind) &&
                  list(
                    kind === "ious" ? "Repayment method" : "Payment method",
                    "method",
                    props.config.paymentMethods.filter(
                      (r) => kind !== "creditCardPayments" || r.isCreditCard,
                    ),
                  )}
                {kind === "incomes" &&
                  list("Income source", "source", props.config.incomeSources)}
                {kind === "investments" &&
                  list(
                    "Investment type",
                    "investment",
                    props.config.investmentTypes,
                  )}
                {kind !== "ious" &&
                  list("Bank account", "bank", props.config.bankAccounts)}
                {kind === "ious" && (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text>Show paid IOUs</Text>
                    <Switch
                      accessibilityLabel="Show paid IOUs"
                      value={f.showPaid}
                      onValueChange={(value) => {
                        setFilters((prev) => ({ ...prev, showPaid: value }));
                        setError("");
                      }}
                    />
                  </View>
                )}
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {(["min", "max"] as const).map((key, i) => (
                    <TextInput
                      key={key}
                      mode="outlined"
                      style={{ flex: 1, minWidth: 0 }}
                      label={i ? "Maximum ₹" : "Minimum ₹"}
                      accessibilityLabel={
                        i ? "Maximum amount" : "Minimum amount"
                      }
                      value={f[key]}
                      onChangeText={(v) => set(key, v.trim())}
                      keyboardType="decimal-pad"
                    />
                  ))}
                </View>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {(["from", "to"] as const).map((key, i) => (
                    <TextInput
                      key={key}
                      mode="outlined"
                      style={{ flex: 1, minWidth: 0 }}
                      label={i ? "End date" : "Start date"}
                      placeholder="YYYY-MM-DD"
                      accessibilityLabel={i ? "End date" : "Start date"}
                      value={f[key]}
                      onChangeText={(v) => set(key, v.trim())}
                    />
                  ))}
                </View>
                <ChoiceField
                  open={setChoosing}
                  label="Sort by"
                  value={f.sort}
                  options={[
                    { value: "newest", label: "Newest first" },
                    { value: "oldest", label: "Oldest first" },
                    { value: "largest", label: "Largest amount" },
                    { value: "smallest", label: "Smallest amount" },
                  ]}
                  onSelect={(v) => v && set("sort", v)}
                />
                {!!error && <Text accessibilityRole="alert">{error}</Text>}
              </>
            )}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          {choosing ? (
            <Button onPress={() => setChoosing(null)}>Back</Button>
          ) : (
            <>
              <Button
                onPress={() => {
                  setKind("");
                  setFilters(defaultFilters);
                  setError("");
                }}
              >
                Reset
              </Button>
              <Button onPress={props.onClose}>Cancel</Button>
              <Button
                mode="contained"
                onPress={() => {
                  const message = filterError(f, month);
                  if (message) setError(message);
                  else props.onApply(month, kind, f);
                }}
              >
                Apply
              </Button>
            </>
          )}
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
