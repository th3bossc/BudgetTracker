import { Text as ErrorText } from "react-native-paper";
import BankAccountForm from "@/components/forms/bank-account-form";
import { addBankAccount } from "@/services/bank-account-service";
import type { BankAccountCreateInput } from "@/types/create";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Appbar, Surface, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CreateBankAccountPage() {
    const router = useRouter();
    const theme = useTheme();
    const [loading, setLoading] = useState(false);

    const [saveError, setSaveError] = useState("");
    const handleSubmit = async (data: BankAccountCreateInput) => {
        try {
            setLoading(true);
            await addBankAccount(data);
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
                <Appbar.Content title="Create Bank Account" />
            </Appbar.Header>

            <Surface
                style={{
                    flex: 1,
                    padding: 20,
                    backgroundColor: theme.colors.background,
                }}
            >
                {!!saveError && <ErrorText accessibilityRole="alert">{saveError}</ErrorText>}
                <BankAccountForm
                    onSubmit={handleSubmit}
                    loading={loading}
                />
            </Surface>
        </SafeAreaView>
    );
}
