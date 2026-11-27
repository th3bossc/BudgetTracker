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
import { Expense } from "@/types/schema";
import { ExpenseCreateInput, ExpenseUpdateInput } from "@/types/create";
import { getSelectableOptions } from "@/utils/archived-options";

interface Props {
    initialData?: Expense,
    onSubmit: ((data: ExpenseCreateInput) => Promise<void>) | ((data: ExpenseUpdateInput) => Promise<void>);
    loading: boolean;
}

export default function ExpenseForm({
    initialData,
    onSubmit,
    loading,
}: Props) {
    const router = useRouter();
    const { categories, paymentMethods } = useFinanceConfig();

    const [amount, setAmount] = useState(
        initialData?.amount?.toString() ?? ""
    );
    const [description, setDescription] = useState<string>(
        initialData?.description ?? ""
    );
    const [categoryId, setCategoryId] = useState<string>(
        initialData?.category.id ?? ""
    );
    const [date, setDate] = useState<Date>(
        initialData?.date ?? new Date()
    );

    const [paymentMethodId, setPaymentMethodId] = useState<string>(
        initialData?.paymentMethod.id ?? ""
    )

    const [error, setError] = useState<string | null>(null);

    const categoryOptions = [
        ...getSelectableOptions(categories, categoryId),
        { label: "+ Add New Category", value: "__add_new__" },
    ];

    const paymentMethodOptions = [
        ...getSelectableOptions(paymentMethods, paymentMethodId),
        { label: "+ Add New Payment Method", value: "__add_new__"}
    ]

    const handleSubmit = async () => {
        if (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || !categoryId || !paymentMethodId) {
            setError(!(Number(amount) > 0) ? "Enter a positive amount." : !categoryId ? "Choose a category." : "Choose a payment method.");
            return;
        }

        const selectedCategory = categories.find(item => item.id === categoryId);

        try { await onSubmit({
            amount: Number(amount),
            description,
            category: { id: categoryId, name: selectedCategory?.name },
            paymentMethod: { id: paymentMethodId },
            date,
            monthKey: getMonthKey(date),
        });

        setError(null);
        } catch { setError("Could not save the expense. Your draft is still here."); }
    };

    return (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>

            <TextInput
                autoFocus
                label="Amount"
                value={amount}
                onChangeText={setAmount}
                keyboardType="numeric"
                mode="outlined"
            />

            <TextInput
                label="Description"
                value={description}
                onChangeText={setDescription}
                mode="outlined"
            />

            <Dropdown
                label="Category"
                mode="outlined"
                value={categoryId}
                options={categoryOptions}
                onSelect={(val?: string) => {
                    if (!val)
                        return;
                    if (val === "__add_new__") {
                        router.push("/expense-category/create");
                        return;
                    }
                    setCategoryId(val);
                }}
            />

            <Dropdown
                label="Payment method"
                mode="outlined"
                value={paymentMethodId}
                options={paymentMethodOptions}
                onSelect={(val?: string) => {
                    if (!val)
                        return;
                    if (val === "__add_new__") {
                        router.push('/payment-method/create');
                        return;
                    }
                    setPaymentMethodId(val);
                }}
            />

            <TransactionDate date={date} onChange={setDate}/>

            {error && (
                <HelperText type="error" visible>
                    {error}
                </HelperText>
            )}

            <Divider />

            <Button
                mode="contained"
                onPress={handleSubmit}
                loading={loading}
                disabled={loading}
                contentStyle={{ paddingVertical: 8 }}
            >
                {initialData ? "Update Expense" : "Create Expense"}
            </Button>

        </ScrollView>
    );
}
