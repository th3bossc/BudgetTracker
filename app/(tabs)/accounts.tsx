import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
    ActivityIndicator,
    Button,
    Divider,
    List,
    Text,
} from "react-native-paper";
import LedgerScreen from "@/components/common/ledger-screen";
import { useBankAccountsData } from "@/hooks/use-bank-accounts-data";
import { useCreditCardData } from "@/hooks/use-credit-card-data";
import { formatCurrency } from "@/utils/number";
import { getMonthKey } from "@/utils/date";

function open(kind: string, id: string) {
    router.push({ pathname: "/account/[id]" as never, params: { id, kind } });
}
export default function Accounts() {
    const month = getMonthKey(new Date());
    const banks = useBankAccountsData(month);
    const cards = useCreditCardData(month);
    const { card } = useLocalSearchParams<{ card?: string }>();
    useEffect(() => {
        if (card) {
            router.setParams({ card: undefined });
            open("card", card);
        }
    }, [card]);
    return (
        <LedgerScreen
            title="Accounts"
            action={
                <Button
                    mode="contained"
                    icon="plus"
                    onPress={() => router.push("/bank-account/create")}
                >
                    Add account
                </Button>
            }
        >
            <Text variant="titleMedium">Bank accounts</Text>
            {banks.archiveError ? (
                <Text accessibilityRole="alert">{banks.archiveError}</Text>
            ) : banks.loading ? (
                <ActivityIndicator />
            ) : banks.accounts.length ? (
                banks.accounts.map((bank) => (
                    <List.Item
                        accessibilityRole="button"
                        key={bank.id}
                        title={bank.name}
                        titleNumberOfLines={2}
                        description={formatCurrency(bank.currentBalance)}
                        left={(p) => <List.Icon {...p} icon="bank-outline" />}
                        right={(p) => <List.Icon {...p} icon="chevron-right" />}
                        onPress={() => open("bank", bank.id)}
                    />
                ))
            ) : (
                <Text>No bank accounts yet.</Text>
            )}
            <Divider />
            <Text variant="titleMedium">Credit cards</Text>
            {cards.archiveError ? (
                <Text accessibilityRole="alert">{cards.archiveError}</Text>
            ) : cards.loading ? (
                <ActivityIndicator />
            ) : cards.visibleCreditCards.length ? (
                cards.visibleCreditCards.map((card) => (
                    <List.Item
                        accessibilityRole="button"
                        key={card.id}
                        title={card.name}
                        titleNumberOfLines={2}
                        description={
                            formatCurrency(Math.abs(card.liabilityBalance)) +
                            (card.liabilityBalance < 0
                                ? " credit"
                                : " outstanding")
                        }
                        left={(p) => (
                            <List.Icon {...p} icon="credit-card-outline" />
                        )}
                        right={(p) => <List.Icon {...p} icon="chevron-right" />}
                        onPress={() => open("card", card.id)}
                    />
                ))
            ) : (
                <Text>No credit cards yet.</Text>
            )}
            <Button
                style={{ alignSelf: "flex-start" }}
                onPress={() => router.push("/payment-method/create")}
            >
                Add payment method
            </Button>
        </LedgerScreen>
    );
}
