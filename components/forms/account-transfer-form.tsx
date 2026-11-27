import { useState } from "react";
import { ScrollView } from "react-native";
import { Button, Divider, HelperText, TextInput } from "react-native-paper";
import TransactionDate from "@/components/form-fields/transaction-date";
import { Dropdown } from "@/components/form-fields/keyboard-aware-dropdown";
import { useFinanceConfig } from "@/hooks/use-finance-config";
import { useRouter } from "expo-router";
import { getMonthKey } from "@/utils/date";
import type { AccountTransfer } from "@/types/schema";
import type { AccountTransferCreateInput, AccountTransferUpdateInput } from "@/types/create";
import { getSelectableOptions } from "@/utils/archived-options";

interface Props {
    initialData?: AccountTransfer;
    defaultFromId?: string;
    onSubmit: ((data: AccountTransferCreateInput) => Promise<void>) | ((data: AccountTransferUpdateInput) => Promise<void>);
    loading?: boolean;
}

export default function AccountTransferForm({
    initialData,
    defaultFromId,
    onSubmit,
    loading,
}: Props) {
    const router = useRouter();
    const { bankAccounts } = useFinanceConfig();

    const [fromBankAccountId, setFromBankAccountId] = useState(
        initialData?.fromBankAccount.id ?? defaultFromId ?? ""
    );
    const [toBankAccountId, setToBankAccountId] = useState(
        initialData?.toBankAccount.id ?? ""
    );
    const [amount, setAmount] = useState(initialData?.amount?.toString() ?? "");
    const [description, setDescription] = useState(initialData?.description ?? "");
    const [date, setDate] = useState<Date>(initialData?.date ?? new Date());
    const [error, setError] = useState<string | null>(null);

    const getBankAccountOptions = (selectedId: string) => [
        ...getSelectableOptions(bankAccounts, selectedId),
        { label: "+ Add New Bank Account", value: "__add_new__" },
    ];

    const handleSubmit = async () => {
        const parsedAmount = Number(amount);

        if (!fromBankAccountId || !toBankAccountId) {
            setError("From and to accounts are required.");
            return;
        }

        if (fromBankAccountId === toBankAccountId) {
            setError("From and to accounts must be different.");
            return;
        }

        if (!amount || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
            setError("Amount must be a positive number.");
            return;
        }

        await onSubmit({
            fromBankAccount: { id: fromBankAccountId },
            toBankAccount: { id: toBankAccountId },
            amount: parsedAmount,
            description,
            date,
            monthKey: getMonthKey(date),
        });

        setError(null);
    };

    return (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
            <Dropdown
                label="From Account"
                mode="outlined"
                value={fromBankAccountId}
                options={getBankAccountOptions(fromBankAccountId)}
                onSelect={(val?: string) => {
                    if (!val) {
                        return;
                    }

                    if (val === "__add_new__") {
                        router.push("/bank-account/create");
                        return;
                    }

                    setFromBankAccountId(val);
                }}
            />

            <Dropdown
                label="To Account"
                mode="outlined"
                value={toBankAccountId}
                options={getBankAccountOptions(toBankAccountId)}
                onSelect={(val?: string) => {
                    if (!val) {
                        return;
                    }

                    if (val === "__add_new__") {
                        router.push("/bank-account/create");
                        return;
                    }

                    setToBankAccountId(val);
                }}
            />

            <TextInput
                label="Amount"
                value={amount}
                onChangeText={setAmount}
                keyboardType="numeric"
                mode="outlined"
            />

            <TextInput
                label="Description (optional)"
                value={description}
                onChangeText={setDescription}
                mode="outlined"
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
                loading={loading} disabled={loading}
                contentStyle={{ paddingVertical: 8 }}
            >
                {initialData ? "Update Transfer" : "Create Transfer"}
            </Button>
        </ScrollView>
    );
}
