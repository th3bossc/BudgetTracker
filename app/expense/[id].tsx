import ExpenseForm from "@/components/forms/expense-form";
import {
  getExpenses,
  updateExpense,
} from "@/services/expense-service";
import { getIous } from "@/services/iou-service";
import { ExpenseUpdateInput } from "@/types/create";
import type { Expense } from "@/types/schema";
import { getIouRecoveredAmount } from "@/utils/iou";
import { formatCurrency } from "@/utils/number";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Appbar,
  Divider,
  Surface,
  Text,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function EditExpensePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();

  const [expense, setExpense] = useState<Expense | null>(null);
  const [recoveredAmount, setRecoveredAmount] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    const fetchExpense = async () => {
      const [expenses, ious] = await Promise.all([
        getExpenses(),
        getIous(),
      ]);
      const found = expenses.find(e => e.id === id);
      setExpense(found ?? null);
      if (found) {
        const recovered = ious
          .filter(item => item.expense.id === found.id)
          .reduce((sum, item) => sum + getIouRecoveredAmount(item), 0);
        setRecoveredAmount(recovered);
      } else {
        setRecoveredAmount(0);
      }
      setInitialLoading(false);
    };

    if (id) fetchExpense();
  }, [id]);

  const handleSubmit = async (data: ExpenseUpdateInput) => {
    if (!id) return;
    try {
      setLoading(true);
      await updateExpense(id, data);
      router.back();
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flexGrow: 1, backgroundColor: theme.colors.background }}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Edit Expense" />
      </Appbar.Header>

      <Surface
        style={{ width: "100%", maxWidth: 560, alignSelf: "center",
          flex: 1,
          padding: 20,
          backgroundColor: theme.colors.background,
        }}
      >
        {initialLoading ? (
          <ActivityIndicator />
        ) : expense ? (
          <>
            <Text variant="bodyMedium">
              Paid by you: {formatCurrency(expense.amount)}
            </Text>
            <Text variant="bodyMedium">
              Recovered: {formatCurrency(recoveredAmount)}
            </Text>
            <Text variant="bodyMedium">
              Net cost: {formatCurrency(Math.max(expense.amount - recoveredAmount, 0))}
            </Text>

            <Divider style={{ marginVertical: 12 }} />

            <ExpenseForm
              initialData={expense}
              onSubmit={handleSubmit}
              loading={loading}
            />
          </>
        ) : null}
      </Surface>
    </SafeAreaView>
  );
}
