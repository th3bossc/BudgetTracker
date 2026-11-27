import { Text as ErrorText } from "react-native-paper";
import InvestmentForm from "@/components/forms/investment-form";
import { addInvestment } from "@/services/investment-service";
import { InvestmentCreateInput } from "@/types/create";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Appbar, Surface, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CreateInvestmentPage() {
  const router = useRouter();
  const theme = useTheme();
  const [loading, setLoading] = useState(false);

  const [saveError, setSaveError] = useState("");
  const handleSubmit = async (data: InvestmentCreateInput) => {
    try {
      setLoading(true);
      await addInvestment(data);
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
        <Appbar.Content title="Create Investment" />
      </Appbar.Header>

      <Surface
        style={{ width: "100%", maxWidth: 560, alignSelf: "center",
          flex: 1,
          padding: 20,
          backgroundColor: theme.colors.background,
        }}
      >
        {!!saveError && <ErrorText accessibilityRole="alert">{saveError}</ErrorText>}
        <InvestmentForm
          onSubmit={handleSubmit}
          loading={loading}
        />
      </Surface>
    </SafeAreaView>
  );
}
