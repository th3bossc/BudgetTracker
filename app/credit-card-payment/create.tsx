import CreditCardPaymentForm from "@/components/forms/credit-card-payment-form";
import { addCreditCardPayment } from "@/services/credit-card-payment-service";
import type { CreditCardPaymentCreateInput } from "@/types/create";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Appbar, Surface, Text,useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CreateCreditCardPaymentPage() {
    const { paymentMethodId,statementId } = useLocalSearchParams<{ paymentMethodId?: string;statementId?:string }>();
    const [error,setError]=useState("");
    const router = useRouter();
    const theme = useTheme();
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (data: CreditCardPaymentCreateInput) => {
        try {
            setLoading(true);
            if(statementId && data.paymentMethod.id!==paymentMethodId)throw new Error("Payment must use the statement’s card.");
            await addCreditCardPayment({...data,...(statementId?{statementId}:{})});
            router.back();
        } catch (error) {
            setError(error instanceof Error?error.message:"Payment was not saved.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={{ flexGrow: 1, backgroundColor: theme.colors.background }}>
            <Appbar.Header statusBarHeight={0}>
                <Appbar.BackAction onPress={() => router.back()} />
                <Appbar.Content title="Record Credit Card Payment" />
            </Appbar.Header>

            <Surface
                style={{ width: "100%", maxWidth: 560, alignSelf: "center",
                    flex: 1,
                    padding: 20,
                    backgroundColor: theme.colors.background,
                }}
            >
                {!!error && <Text accessibilityRole="alert">{error}</Text>}
                <CreditCardPaymentForm
                    defaultPaymentMethodId={paymentMethodId}
                    onSubmit={handleSubmit}
                    loading={loading}
                />
            </Surface>
        </SafeAreaView>
    );
}
