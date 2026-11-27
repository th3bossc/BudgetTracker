import ExpenseForm from "@/components/forms/expense-form";
import { addExpense } from "@/services/expense-service";
import type { ExpenseCreateInput } from "@/types/create";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Appbar,
  SegmentedButtons,
  Surface,
  useTheme
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CreateExpensePage() {
  const router = useRouter();
  const theme = useTheme();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (data: ExpenseCreateInput) => {
    try {
      setLoading(true);
      await addExpense(data);
      router.back();
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flexGrow: 1, backgroundColor: theme.colors.background }}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Create Expense" />
      </Appbar.Header>

      <Surface
        style={{
          flex: 1,
          padding: 16, gap: 16, width: "100%", maxWidth: 560, alignSelf: "center",
          backgroundColor: theme.colors.background,
        }}
      >
        <SegmentedButtons value="expense" onValueChange={type => { if(type==="income") router.replace("/income/create"); if(type==="investment") router.replace("/investment/create"); }} buttons={[{value:"expense",label:"Expense"},{value:"income",label:"Income"},{value:"investment",label:"Investment"}]}/>
        <ExpenseForm
          onSubmit={handleSubmit}
          loading={loading}
        />
      </Surface>
    </SafeAreaView>
  );
}
