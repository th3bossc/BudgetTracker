import { useState } from "react";
import { View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import {
    ActivityIndicator,
    Button,
    Divider,
    ProgressBar,
    SegmentedButtons,
    Text,
    useTheme,
} from "react-native-paper";
import { router } from "expo-router";
import LedgerScreen from "@/components/common/ledger-screen";
import Agenda from "@/components/agenda";
import { useMonthlyBudgetData } from "@/hooks/use-monthly-budget-data";
import { useMonthlyPaymentChannelBudgetData } from "@/hooks/use-monthly-payment-channel-budget-data";
import { getMonthKey } from "@/utils/date";
import { generateMonthOptions } from "@/utils/month-utils";
import { formatCurrency } from "@/utils/number";
import { Dropdown } from "@/components/form-fields/keyboard-aware-dropdown";

type Row = {
    id: string;
    name: string;
    used: number;
    budget: number;
    pending: number;
};
function Limits({
    rows,
    loading,
    edit,
}: {
    rows: Row[];
    loading: boolean;
    edit: () => void;
}) {
    const { colors } = useTheme();
    if (loading)
        return <ActivityIndicator accessibilityLabel="Loading budgets" />;
    return (
        <>
            <Button
                mode="contained"
                onPress={edit}
                style={{ alignSelf: "flex-start" }}
            >
                {rows.some((row) => row.budget > 0)
                    ? "Edit budgets"
                    : "Set budgets"}
            </Button>
            {rows.map((row) => {
                const progress = row.budget > 0 ? Math.min(1, Math.max(0, row.used / row.budget)) : 0;
                return (
                    <View key={row.id} style={{ gap: 8 }}>
                        <Text variant="titleMedium">{row.name}</Text>
                        <Text>
                            {formatCurrency(row.used)} spent ·{" "}
                            {row.budget
                                ? formatCurrency(row.budget) + " limit"
                                : "No limit set"}
                        </Text>
                        {row.budget > 0 && (
                            <>
                                <View style={{ height: 4, flexShrink: 0, width: "100%" }}>
                                    <ProgressBar
                                        progress={progress}
                                        accessibilityLabel={row.name + " budget used"}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-valuenow={Math.round(100 * progress)}
                                        color={row.used > row.budget ? colors.error : colors.primary}
                                    />
                                </View>
                                <Text variant="bodySmall">
                                    {formatCurrency(
                                        Math.abs(row.budget - row.used),
                                    )}{" "}
                                    {row.used > row.budget
                                        ? "over budget"
                                        : "remaining"}
                                </Text>
                            </>
                        )}
                        {row.pending > 0 && (
                            <Text>
                                Pending recovery {formatCurrency(row.pending)}
                            </Text>
                        )}
                        <Divider />
                    </View>
                );
            })}
        </>
    );
}
function Categories({ month }: { month: string }) {
    const { loading, budgetUsed } = useMonthlyBudgetData(month);
    return (
        <Limits
            loading={loading}
            edit={() => router.push(`/budget/${month}`)}
            rows={budgetUsed.map((r) => ({
                ...r.category,
                used: r.amountUsed,
                budget: r.budget,
                pending: r.amountYetToGetBack,
            }))}
        />
    );
}
function Methods({ month }: { month: string }) {
    const { loading, budgetUsed } = useMonthlyPaymentChannelBudgetData(month);
    return (
        <Limits
            loading={loading}
            edit={() => router.push(`/payment-channel-budget/${month}`)}
            rows={budgetUsed.map((r) => ({
                ...r.paymentMethod,
                used: r.amountUsed,
                budget: r.budget,
                pending: r.amountPending,
            }))}
        />
    );
}
export default function Plan() {
    const [view, setView] = useState("upcoming");
    const [dimension, setDimension] = useState("category");
    const [month, setMonth] = useState(getMonthKey(new Date()));
    const focused = useIsFocused();
    return (
        <LedgerScreen title="Plan">
            <SegmentedButtons
                value={view}
                onValueChange={setView}
                buttons={[
                    { value: "upcoming", label: "Upcoming" },
                    { value: "budgets", label: "Budgets" },
                ]}
            />
            {focused &&
                (view === "upcoming" ? (
                    <Agenda />
                ) : (
                    <>
                        <Dropdown
                            label="Budget month"
                            value={month}
                            options={generateMonthOptions(24)}
                            onSelect={(value) => value && setMonth(value)}
                        />
                        <SegmentedButtons
                            value={dimension}
                            onValueChange={setDimension}
                            buttons={[
                                { value: "category", label: "Category" },
                                { value: "method", label: "Payment method" },
                            ]}
                        />
                        {dimension === "category" ? (
                            <Categories key={month} month={month} />
                        ) : (
                            <Methods key={month} month={month} />
                        )}
                    </>
                ))}
        </LedgerScreen>
    );
}
