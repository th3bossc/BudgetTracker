import { useState } from "react";
import { ScrollView } from "react-native";
import {
    TextInput,
    Button,
    HelperText,
    Divider,
} from "react-native-paper";
import TransactionDate from "@/components/form-fields/transaction-date";
import { Dropdown } from "@/components/form-fields/keyboard-aware-dropdown";
import { useFinanceConfig } from "@/hooks/use-finance-config";
import { useRouter } from "expo-router";
import { getMonthKey } from "@/utils/date";
import type { Investment } from "@/types/schema";
import { InvestmentCreateInput, InvestmentUpdateInput } from "@/types/create";
import { getSelectableOptions } from "@/utils/archived-options";

interface Props {
    initialData?: Investment;
    onSubmit: ((data: InvestmentCreateInput) => Promise<void>) | ((data: InvestmentUpdateInput) => Promise<void>);
    loading?: boolean;
}

export default function InvestmentForm({
    initialData,
    onSubmit,
    loading,
}: Props) {
    const router = useRouter();
    const { investmentTypes, paymentMethods } = useFinanceConfig();

    const [name, setName] = useState(
        initialData?.name ?? ""
    );
    const [amount, setAmount] = useState(
        initialData?.amount?.toString() ?? ""
    );
    const [description, setDescription] = useState(
        initialData?.description ?? ""
    );
    const [typeId, setTypeId] = useState(
        initialData?.type?.id ?? ""
    );
    const [paymentMethodId, setPaymentMethodId] = useState(
        initialData?.paymentMethod?.id ?? "__none__"
    );
    const [date, setDate] = useState<Date>(
        initialData?.date ?? new Date()
    );

    const [error, setError] = useState<string | null>(null);

    const typeOptions = [
        ...getSelectableOptions(investmentTypes, typeId),
        { label: "+ Add New Investment Type", value: "__add_new__" },
    ];

    const paymentMethodOptions = [
        { label: "No Payment Method", value: "__none__" },
        ...getSelectableOptions(paymentMethods, paymentMethodId),
        { label: "+ Add New Payment Method", value: "__add_new__" },
    ];

    const handleSubmit = async () => {
        if (!name || !amount || !typeId) {
            setError("Name, amount and type are required.");
            return;
        }

        await onSubmit({
            name,
            type: { id: typeId },
            paymentMethod: paymentMethodId === "__none__"
                ? undefined
                : { id: paymentMethodId },
            description,
            amount: Number(amount),
            date,
            monthKey: getMonthKey(date),
        });

        setError(null);
    };

    return (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>

            <TextInput
                label="Investment Name"
                value={name}
                onChangeText={setName}
                mode="outlined"
            />

            <Dropdown
                label="Investment Type"
                mode="outlined"
                value={typeId}
                options={typeOptions}
                onSelect={(val?: string) => {
                    if (!val)
                        return;
                    if (val === "__add_new__") {
                        router.push("/investment-type/create");
                        return;
                    }
                    setTypeId(val);
                }}
            />

            <Dropdown
                label="Payment Method (Optional)"
                mode="outlined"
                value={paymentMethodId}
                options={paymentMethodOptions}
                onSelect={(val?: string) => {
                    if (!val)
                        return;
                    if (val === "__add_new__") {
                        router.push("/payment-method/create");
                        return;
                    }
                    setPaymentMethodId(val);
                }}
            />

            <TextInput
                label="Amount"
                value={amount}
                onChangeText={setAmount}
                keyboardType="numeric"
                mode="outlined"
            />

            <TransactionDate date={date} onChange={setDate}/>

            <TextInput
                label="Description"
                value={description}
                onChangeText={setDescription}
                mode="outlined"
            />

            {error && (
                <HelperText type="error" visible>
                    {error}
                </HelperText>
            )}

            <Divider />

            <Button
                mode="contained"
                onPress={handleSubmit}
                loading={loading} disabled={loading}
                contentStyle={{ paddingVertical: 8 }}
            >
                {initialData ? "Update Investment" : "Create Investment"}
            </Button>

        </ScrollView>
    );
}
