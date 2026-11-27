import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Button, List, Text } from "react-native-paper";
import LedgerScreen from "@/components/common/ledger-screen";
import Projections from "@/components/projections";
import Reconciliation from "@/components/reconciliation";
import Statements from "@/components/statements";
import { useBankAccountsData } from "@/hooks/use-bank-accounts-data";
import { useCreditCardData } from "@/hooks/use-credit-card-data";
import { getMonthKey } from "@/utils/date";
import { formatCurrency } from "@/utils/number";

function Bank({ id }: { id: string }) {
    const banks = useBankAccountsData(getMonthKey(new Date()));
    const account = banks.accounts.find((row) => row.id === id);
    const [section, setSection] = useState("Activity");
    const [count, setCount] = useState(20);
    if (banks.archiveError || banks.loading || !account)
        return <Status loading={banks.loading} error={banks.archiveError} />;
    const rows = banks.movements
        .filter((r) => r.bank === id)
        .sort((a, b) => b.day.localeCompare(a.day));
    return (
        <LedgerScreen title={account.name} action={<Back />}>
            <Text variant="labelLarge">Current balance</Text>
            <Text variant="headlineMedium">
                {formatCurrency(account.currentBalance)}
            </Text>
            {account.minimumBalance != null && (
                <Text>
                    Minimum balance {formatCurrency(account.minimumBalance)}
                </Text>
            )}
            <Button
                mode="contained"
                onPress={() =>
                    router.push({
                        pathname: "/account-transfer/create",
                        params: { fromBankAccountId: id },
                    })
                }
            >
                Transfer from this account
            </Button>
            {["Activity", "Projection", "Reconciliation"].map((label) => (
                <List.Accordion
                    key={label}
                    title={label}
                    expanded={section === label}
                    onPress={() => setSection(section === label ? "" : label)}
                >
                    {section === label &&
                        (label === "Projection" ? (
                            <Projections
                                accounts={[account]}
                                methods={banks.paymentMethods}
                                movements={banks.movements}
                            />
                        ) : label === "Reconciliation" ? (
                            <Reconciliation
                                account={account}
                                movements={banks.movements}
                            />
                        ) : (
                            <>
                                {!rows.length && <Text>No movements yet.</Text>}
                                {rows.slice(0, count).map((r) => (
                                    <List.Item
                                        key={r.id}
                                        title={r.label}
                                        description={
                                            r.day +
                                            " · " +
                                            formatCurrency(r.paise / 100)
                                        }
                                    />
                                ))}
                                {rows.length > count && (
                                    <Button
                                        onPress={() => setCount((n) => n + 20)}
                                    >
                                        Show more
                                    </Button>
                                )}
                            </>
                        ))}
                </List.Accordion>
            ))}
            <Button
                onPress={() => router.push(("/bank-account/" + id) as never)}
            >
                Edit account
            </Button>
        </LedgerScreen>
    );
}
function Card({ id }: { id: string }) {
    const cards = useCreditCardData(getMonthKey(new Date()));
    const card = cards.creditCards.find((row) => row.id === id);
    if (cards.archiveError || cards.loading || !card)
        return <Status loading={cards.loading} error={cards.archiveError} />;
    return (
        <LedgerScreen title={card.name} action={<Back />}>
            <Text variant="labelLarge">
                {card.liabilityBalance < 0
                    ? "Credit balance"
                    : "Outstanding balance"}
            </Text>
            <Text variant="headlineMedium">
                {formatCurrency(Math.abs(card.liabilityBalance))}
            </Text>
            <Text>
                {card.availableCredit == null
                    ? "Limit unset"
                    : "Available credit " +
                      formatCurrency(card.availableCredit)}
            </Text>
            <Button
                mode="contained"
                onPress={() =>
                    router.push({
                        pathname: "/credit-card-payment/create",
                        params: { paymentMethodId: id },
                    })
                }
            >
                Record card payment
            </Button>
            <Statements
                archiveReports={cards.archiveReports}
                ious={cards.ious}
                card={card}
                expenses={cards.expenses}
                investments={cards.investments}
                payments={cards.payments}
            />
        </LedgerScreen>
    );
}
function Back() {
    return (
        <Button
            icon="arrow-left"
            onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/accounts")
            }
        >
            Accounts
        </Button>
    );
}
function Status({
    loading,
    error,
}: {
    loading: boolean;
    error?: string | null;
}) {
    return (
        <LedgerScreen title="Account" action={<Back />}>
            {loading ? (
                <ActivityIndicator />
            ) : (
                <Text>{error || "Account unavailable."}</Text>
            )}
        </LedgerScreen>
    );
}
export default function AccountDetail() {
    const { id, kind } = useLocalSearchParams<{ id: string; kind: string }>();
    return kind === "card" ? <Card id={id} /> : <Bank id={id} />;
}
