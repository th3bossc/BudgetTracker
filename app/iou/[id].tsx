import IouForm from "@/components/forms/iou-form";
import { getIous, updateIou } from "@/services/iou-service";
import type { IouUpdateInput } from "@/types/create";
import type { Iou } from "@/types/schema";
import { getExpenses } from "@/services/expense-service";
import { useFinanceConfig } from "@/hooks/use-finance-config";
import { formatCurrency } from "@/utils/number";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Appbar,
  Button,
  Surface,
  Text,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { View } from "react-native";

export default function EditIouPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { paymentMethods } = useFinanceConfig();

  const [iou, setIou] = useState<Iou | null>(null);
  const [expenseDescription, setExpenseDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    const fetchIou = async () => {
      try {
        const [ious, expenses] = await Promise.all([getIous(), getExpenses()]);
        const found = ious.find(item => item.id === id);
        setIou(found ?? null);
        setExpenseDescription(
          expenses.find(item => item.id === found?.expense.id)?.description ?? "",
        );
      } finally {
        setInitialLoading(false);
      }
    };

    if (id) {
      void fetchIou();
    }
  }, [id]);

  const handleSubmit = async (data: IouUpdateInput) => {
    if (!id)
      return;

    try {
      setLoading(true);
      await updateIou(id, data);
      router.back();
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsPaid = () => router.push({pathname:"/iou/repay" as never,params:{id}});

  return (
    <SafeAreaView style={{ flexGrow: 1, backgroundColor: theme.colors.background }}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Edit IOU" />
      </Appbar.Header>

      <Surface
        style={{ width: "100%", maxWidth: 560, alignSelf: "center",
          flex: 1,
          padding: 20,
          gap: 16,
          backgroundColor: theme.colors.background,
        }}
      >
        {initialLoading ? (
          <ActivityIndicator />
        ) : iou ? (
          <>
            {iou.isPaid ? (
              <Text variant="bodyMedium" style={{ color: theme.colors.primary }}>
                This IOU is marked as paid.
              </Text>
            ) : (
              <Button
                mode="outlined"
                onPress={handleMarkAsPaid}
                loading={loading}
              >
                Record repayment
              </Button>
            )}

            <View style={{ gap: 8 }}>
              <Text variant="titleMedium">
                {expenseDescription || `Expense #${iou.expense.id}`}
              </Text>
              <Text variant="bodyMedium">
                Payment method: {paymentMethods.find(method => method.id === iou.paymentMethod.id)?.name ?? iou.paymentMethod.name ?? "Unknown method"}
              </Text>
              <Text variant="bodyMedium">
                Original amount: {formatCurrency(iou.initialAmount)}
              </Text>
              <Text variant="bodyMedium">
                Amount left: {formatCurrency(iou.amountLeft)}
              </Text>
              <Text variant="bodyMedium">
                Created: {iou.createdAt.toLocaleDateString(undefined, { dateStyle: "medium" })}
              </Text>
            </View>

            {iou.legacyRecoveredPaise === undefined ? <IouForm
              initialData={iou}
              expenseId={iou.expense.id}
              expenseMonthKey={iou.expenseMonthKey}
              createdMonthKey={iou.createdMonthKey}
              onSubmit={handleSubmit}
              loading={loading}
            /> : <Text>Remaining: ₹{iou.amountLeft.toFixed(2)}. Recorded repayments are retained in the ledger.</Text>}
          </>
        ) : (
          <Text variant="bodyLarge">IOU not found.</Text>
        )}
      </Surface>
    </SafeAreaView>
  );
}
