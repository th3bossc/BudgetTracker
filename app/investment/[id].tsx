import { Text as ErrorText } from "react-native-paper";
import InvestmentForm from "@/components/forms/investment-form";
import {
  getInvestments,
  updateInvestment,
} from "@/services/investment-service";
import { InvestmentUpdateInput } from "@/types/create";
import { Investment } from "@/types/schema";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Appbar,
  Surface,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function EditInvestmentPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();

  const [investment, setInvestment] = useState<Investment | null>(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    const fetchInvestment = async () => {
      const investments = await getInvestments();
      const found = investments.find(i => i.id === id);
      setInvestment(found ?? null);
      setInitialLoading(false);
    };

    if (id) fetchInvestment();
  }, [id]);

  const [saveError, setSaveError] = useState("");
  const handleSubmit = async (data: InvestmentUpdateInput) => {
    try {
      setLoading(true);
      await updateInvestment(id as string, data);
      router.back();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flexGrow: 1, backgroundColor: theme.colors.background }}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Edit Investment" />
      </Appbar.Header>

      <Surface
        style={{ width: "100%", maxWidth: 560, alignSelf: "center",
          flex: 1,
          padding: 20,
          backgroundColor: theme.colors.background,
        }}
      >
        {!!saveError && <ErrorText accessibilityRole="alert">{saveError}</ErrorText>}
        {initialLoading ? (
          <ActivityIndicator />
        ) : investment ? (
          <InvestmentForm
            initialData={investment}
            onSubmit={handleSubmit}
            loading={loading}
          />
        ) : null}
      </Surface>
    </SafeAreaView>
  );
}
