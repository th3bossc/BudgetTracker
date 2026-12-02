import { useEffect, useState } from "react";
import { View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { router } from "expo-router";
import {
    ActivityIndicator,
    Button,
    Dialog,
    Divider,
    List,
    Portal,
    Searchbar,
    Avatar,
    Icon,
    useTheme,
    Text,
} from "react-native-paper";
import {
    collection,
    onSnapshot,
    orderBy,
    query,
    where,
    type QueryDocumentSnapshot,
} from "firebase/firestore";
import LedgerScreen from "@/components/common/ledger-screen";
import Filters from "@/components/activity/filters";
import {
    defaultFilters,
    matchesActivity,
    entryAmount,
} from "@/utils/activity-filters";
import { dateKey } from "@/utils/reminders";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import { useFinanceConfig } from "@/hooks/use-finance-config";
import { useArchivedMonths } from "@/hooks/use-archived-months";
import { getMonthKey } from "@/utils/date";
import { generateMonthOptions } from "@/utils/month-utils";
import { formatCurrency } from "@/utils/number";
import { Expense } from "@/types/schema";
const sources = [
    ["expenses", "Expense", "expense", "−"],
    ["incomes", "Income", "income", "+"],
    ["investments", "Investment", "investment", "−"],
    ["accountTransfers", "Transfer", "account-transfer", ""],
    ["creditCardPayments", "Card payment", "credit-card-payment", "−"],
    ["ious", "IOU", "iou", ""],
    ["repayments", "Repayment", "", "+"],
    ["bankAccountBalanceAdjustments", "Adjustment", "", ""],
] as const;
type Source = (typeof sources)[number];
type Entry = { doc: QueryDocumentSnapshot; source: Source; time: number };
function lookup(
    ref: { id?: string; name?: string } | undefined,
    options: { id: string; name: string }[],
) {
    return options.find((option) => option.id === ref?.id)?.name || ref?.name;
}
export default function Activity() {
    const uid = useAuth().user?.uid;
    const focused = useIsFocused();
    const config = useFinanceConfig();
    const { colors } = useTheme();
    const [filters, setFilters] = useState(defaultFilters);
    const methods = new Map(
        config.paymentMethods.map((method) => [method.id, method]),
    );
    const archive = useArchivedMonths();
    const [month, setMonth] = useState(getMonthKey(new Date()));
    const [kind, setKind] = useState("");
    const filterCount =
        Object.entries(filters).filter(
            ([key, value]) =>
                value !== defaultFilters[key as keyof typeof defaultFilters],
        ).length + (kind ? 1 : 0);
    const [search, setSearch] = useState("");
    const [panel, setPanel] = useState("");
    const [linkingIou, setLinkingIou] = useState(false);
    const [selected, select] = useState<Entry>();
    const [streams, setStreams] = useState<Record<string, Entry[]>>({});
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);
    const [count, setCount] = useState(30);
    const compacted = archive.reports.has(month);
    const active = sources.filter(
        ([name]) =>
            (!kind || name === kind) &&
            !(
                compacted &&
                ["expenses", "investments", "incomes"].includes(name)
            ),
    );
    const streamSources =
        kind === "ious" && !active.some((s) => s[0] === "expenses")
            ? [...active, sources[0]]
            : active;
    const sourceKey = streamSources.map((s) => s[0]).join(",");
    useEffect(() => {
        if (!uid || !focused || archive.pending) return;
        let live = true;
        setError("");
        const [year, m] = month.split("-").map(Number);
        const start = new Date(year, m - 1, 1),
            end = new Date(year, m, 1);
        const stop = sources
            .filter((s) => sourceKey.split(",").includes(s[0]))
            .map((source) => {
                const field = source[0] === "ious" ? "createdAt" : "date";
                const q = query(
                    collection(db, "users", uid, source[0]),
                    where(field, ">=", start),
                    where(field, "<", end),
                    orderBy(field, "desc"),
                );
                return onSnapshot(
                    q,
                    (snapshot) => {
                        if (live)
                            setStreams((old) => ({
                                ...old,
                                [source[0]]: snapshot.docs.map((doc) => ({
                                    doc,
                                    source,
                                    time: doc.get(field).toMillis(),
                                })),
                            }));
                    },
                    () => live && setError("Could not load activity."),
                );
            });
        return () => {
            live = false;
            stop.forEach((unsubscribe) => unsubscribe());
        };
    }, [uid, focused, month, sourceKey, archive.pending, retry]);
    function changeScope(fn: () => void) {
        setStreams({});
        setCount(30);
        setRetry((n) => n + 1);
        fn();
    }
    const records = active
        .flatMap((s) => streams[s[0]] ?? [])
        .sort(
            (a, b) =>
                b.time - a.time || a.doc.ref.path.localeCompare(b.doc.ref.path),
        );
    const rows = records
        .filter((entry) => {
            const data = entry.doc.data();
            const method = methods.get(data.paymentMethod?.id);
            return matchesActivity(
                filters,
                data,
                dateKey(new Date(entry.time)),
                method?.isCreditCard ? undefined : method?.bankAccount?.id,
            );
        })
        .sort((a, b) => {
            if (kind === "ious" && filters.showPaid) {
                const paid = (entry: Entry) => {
                    const data = entry.doc.data();
                    return data.isPaid || data.amountLeft === 0;
                };
                const statusOrder = Number(paid(a)) - Number(paid(b));
                if (statusOrder) return statusOrder;
            }
            if (filters.sort === "oldest") return a.time - b.time;
            if (filters.sort === "newest") return b.time - a.time;
            const amount = (e: Entry) => Math.abs(entryAmount(e.doc.data()));
            return (
                (filters.sort === "largest" ? -1 : 1) * (amount(a) - amount(b))
            );
        })
        .map((entry) => {
            const d = entry.doc.data();
            const bank = (ref: typeof d.bankAccount) =>
                lookup(ref, config.bankAccounts) || "Unknown account";
            const iouExpense: Expense | undefined = entry.source[0] === "ious"
                ? (streams.expenses?.find(
                      (expense) => expense.doc.id === d.expense?.id,
                  )?.doc.data() as Expense | undefined)
                : undefined;
            const meta =
                entry.source[0] === "accountTransfers"
                    ? bank(d.fromBankAccount) + " → " + bank(d.toBankAccount)
                    : entry.source[0] === "ious"
                    ? [
                          iouExpense?.description,
                          lookup(d.paymentMethod, config.paymentMethods),
                        //   d.isPaid ? "Paid" : "Open",
                      ].filter(Boolean).join(" · ")
                    : [
                          lookup(d.category, config.categories),
                          lookup(d.source, config.incomeSources),
                          lookup(d.type, config.investmentTypes),
                          lookup(d.paymentMethod, config.paymentMethods),
                          lookup(d.bankAccount, config.bankAccounts),
                      ]
                          .filter(Boolean)
                          .join(" · ");
            return {
                entry,
                title: String(
                    d.description || d.name || d.note || entry.source[1],
                ),
                meta: meta || entry.source[1],
                amount: entry.source[3] + formatCurrency(entryAmount(d)),
            };
        })
        .filter((row) =>
            [row.title, row.meta, row.amount, row.entry.source[1]]
                .join(" ")
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
        );
    const applied = [
        config.categories.find((r) => r.id === filters.category)?.name,
        config.paymentMethods.find((r) => r.id === filters.method)?.name,
        config.incomeSources.find((r) => r.id === filters.source)?.name,
        config.investmentTypes.find((r) => r.id === filters.investment)?.name,
        config.bankAccounts.find((r) => r.id === filters.bank)?.name,
        kind === "ious" && filters.showPaid ? "Paid IOUs included" : undefined,
        filters.min && "From " + formatCurrency(Number(filters.min)),
        filters.max && "Up to " + formatCurrency(Number(filters.max)),
        filters.from,
        filters.to,
        (
            {
                oldest: "Oldest first",
                largest: "Largest amount",
                smallest: "Smallest amount",
            } as Record<string, string>
        )[filters.sort],
    ].filter(Boolean);
    const byAmount = filters.sort === "smallest" || filters.sort === "largest";
    const pending = archive.pending || active.some((s) => !streams[s[0]]);
    return (
        <LedgerScreen
            title="Activity"
            action={
                <Button
                    mode="contained"
                    icon="plus"
                    onPress={() => setPanel("add")}
                >
                    Add entry
                </Button>
            }
        >
            {linkingIou && (
                <View>
                    <Text>Select the expense for this IOU.</Text>
                    <Button onPress={() => setLinkingIou(false)}>Cancel</Button>
                </View>
            )}
            <Searchbar
                placeholder="Search this month"
                accessibilityLabel="Search this month"
                value={search}
                onChangeText={(v) => {
                    setSearch(v);
                    setCount(30);
                }}
            />
            <View
                style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                }}
            >
                <Text>
                    {
                        generateMonthOptions(24).find((o) => o.value === month)
                            ?.label
                    }{" "}
                    · {sources.find((s) => s[0] === kind)?.[1] || "All types"}
                </Text>
                <Button icon="tune" onPress={() => setPanel("filters")}>
                    {filterCount ? "Filters · " + filterCount : "Filters"}
                </Button>
            </View>
            {!!applied.length && (
                <Text variant="labelMedium" style={{ color: colors.primary }}>
                    {applied.join(" · ")}
                </Text>
            )}
            {compacted && (
                <Text>
                    Compacted month · individual archived entries are available
                    after restoration.
                </Text>
            )}
            {error || archive.error ? (
                <Button onPress={() => setRetry((n) => n + 1)}>
                    {error || archive.error} Retry
                </Button>
            ) : pending ? (
                <ActivityIndicator />
            ) : !rows.length ? (
                <><Text>
                    {search
                        ? "No matching entries."
                        : "No entries for this selection."}
                </Text>{(search || filterCount>0) && <Button onPress={()=>{setSearch("");setFilters(defaultFilters);changeScope(()=>setKind(""));}}>Clear search and filters</Button>}</>
            ) : null}
            <View>
                {rows
                    .slice(0, count)
                    .map(({ entry, title, meta, amount }, i) => {
                        const date = new Date(entry.time).toLocaleDateString(
                            "en-IN",
                            {
                                dateStyle: "medium",
                            },
                        );
                        const data = entry.doc.data();
                        const isPaidIou = entry.source[0] === "ious" &&
                            (data.isPaid || data.amountLeft === 0);
                        const previousData = i ? rows[i - 1].entry.doc.data() : undefined;
                        const previousWasPaidIou = i > 0 && rows[i - 1].entry.source[0] === "ious" &&
                            (previousData?.isPaid || previousData?.amountLeft === 0);
                        const showPaidDivider = kind === "ious" && filters.showPaid && isPaidIou && !previousWasPaidIou;
                        return (
                            <View key={entry.doc.ref.path}>
                                {showPaidDivider && (
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, marginBottom: 4 }}>
                                        <Divider style={{ flex: 1 }} />
                                        <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>Paid IOUs</Text>
                                        <Divider style={{ flex: 1 }} />
                                    </View>
                                )}
                                {!byAmount &&
                                    (!i ||
                                        new Date(
                                            rows[i - 1].entry.time,
                                        ).toDateString() !==
                                            new Date(
                                                entry.time,
                                            ).toDateString()) && (
                                        <Text
                                            variant="labelLarge"
                                            style={{
                                                color: colors.onSurfaceVariant,
                                                marginTop: 10,
                                                marginBottom: 4,
                                            }}
                                        >
                                            {date}
                                        </Text>
                                    )}
                                <List.Item
                                    accessibilityRole="button"
                                    accessibilityLabel={
                                        title + ", " + meta + ", " + amount
                                    }
                                    left={() => (
                                        <Avatar.Icon
                                            size={36}
                                            style={{
                                                alignSelf: "center",
                                                backgroundColor:
                                                    entry.source[3] === "+"
                                                        ? colors.primaryContainer
                                                        : colors.surfaceVariant,
                                            }}
                                            color={colors.onSurfaceVariant}
                                            icon={
                                                {
                                                    expenses: "basket-outline",
                                                    incomes:
                                                        "arrow-bottom-left",
                                                    investments: "chart-line",
                                                    accountTransfers:
                                                        "bank-transfer",
                                                    creditCardPayments:
                                                        "credit-card-outline",
                                                    ious: "account-clock-outline",
                                                    repayments: "cash-refund",
                                                    bankAccountBalanceAdjustments:
                                                        "scale-balance",
                                                }[entry.source[0]]
                                            }
                                        />
                                    )}
                                    titleStyle={{ fontWeight: "600" }}
                                    descriptionStyle={{
                                        color: colors.onSurfaceVariant,
                                        marginRight: 12,
                                    }}
                                    title={title}
                                    description={
                                        byAmount ? date + " · " + meta : meta
                                    }
                                    titleNumberOfLines={2}
                                    descriptionNumberOfLines={1}
                                    onPress={() => {
                                        if (
                                            linkingIou &&
                                            entry.source[0] === "expenses"
                                        ) {
                                            setLinkingIou(false);
                                            router.push({
                                                pathname: "/iou/create",
                                                params: {
                                                    expenseId: entry.doc.id,
                                                },
                                            });
                                        } else select(entry);
                                    }}
                                    right={() => (
                                        <View style={{ flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 8 }}>
                                            {isPaidIou ? (
                                                <Icon source="check" size={24} color={colors.primary} />
                                            ) : (
                                                <Text
                                                    numberOfLines={1}
                                                    style={{
                                                        fontWeight: "600",
                                                        color:
                                                            entry.source[3] === "+"
                                                                ? colors.primary
                                                                : colors.onSurface,
                                                        fontVariant: ["tabular-nums"],
                                                        flexShrink: 0,
                                                    }}
                                                >
                                                    {amount}
                                                </Text>
                                            )}
                                        </View>
                                    )}
                                />
                                <Divider />
                            </View>
                        );
                    })}
            </View>
            {rows.length > count && (
                <Button onPress={() => setCount((n) => n + 30)}>
                    Show more
                </Button>
            )}
            {panel === "filters" && (
                <Filters
                    month={month}
                    kind={kind}
                    filters={filters}
                    config={config}
                    types={sources.map((s) => ({ value: s[0], label: s[1] }))}
                    onClose={() => setPanel("")}
                    onApply={(nextMonth, nextKind, nextFilters) => {
                        if (nextMonth !== month || nextKind !== kind)
                            changeScope(() => {
                                setMonth(nextMonth);
                                setKind(nextKind);
                            });
                        setFilters(nextFilters);
                        setLinkingIou(false);
                        setCount(30);
                        setPanel("");
                    }}
                />
            )}
            <Portal>
                <Dialog
                    visible={panel === "add" || !!selected}
                    onDismiss={() => {
                        setPanel("");
                        select(undefined);
                    }}
                    style={{ alignSelf: "center", width: "92%", maxWidth: 480 }}
                >
                    <Dialog.Title>
                        {selected
                            ? selected.source[1]
                            : panel === "add"
                            ? "Add entry"
                            : "Filters"}
                    </Dialog.Title>
                    <Dialog.ScrollArea>
                        <View style={{ paddingVertical: 8, gap: 4 }}>
                            {panel === "add" &&
                                sources
                                    .filter((s) => s[2])
                                    .map((s) => (
                                        <Button
                                            key={s[0]}
                                            onPress={() => {
                                                setPanel("");
                                                if (s[0] === "ious") {
                                                    setLinkingIou(true);
                                                    setFilters(defaultFilters);
                                                    setSearch("");
                                                    changeScope(() =>
                                                        setKind("expenses"),
                                                    );
                                                } else
                                                    router.push(
                                                        ("/" +
                                                            s[2] +
                                                            "/create") as never,
                                                    );
                                            }}
                                        >
                                            {s[1]}
                                        </Button>
                                    ))}
                            {selected && (
                                <>
                                    <Text>
                                        {selected.doc.get("description") ||
                                            selected.doc.get("name") ||
                                            selected.source[1]}{" "}
                                        ·{" "}
                                        {formatCurrency(
                                            entryAmount(selected.doc.data()),
                                        )}
                                    </Text>
                                    {!!selected.source[2] &&
                                        selected.source[0] !==
                                            "creditCardPayments" && (
                                            <Button
                                                onPress={() => {
                                                    select(undefined);
                                                    router.push(
                                                        ("/" +
                                                            selected.source[2] +
                                                            "/" +
                                                            selected.doc
                                                                .id) as never,
                                                    );
                                                }}
                                            >
                                                Edit entry
                                            </Button>
                                        )}
                                    {[
                                        "expenses",
                                        "incomes",
                                        "creditCardPayments",
                                    ].includes(selected.source[0]) && (
                                        <Button
                                            onPress={() => {
                                                select(undefined);
                                                router.push({
                                                    pathname:
                                                        "/schedule/create",
                                                    params: {
                                                        kind: selected
                                                            .source[0],
                                                        id: selected.doc.id,
                                                    },
                                                });
                                            }}
                                        >
                                            Schedule repeat
                                        </Button>
                                    )}
                                </>
                            )}
                        </View>
                    </Dialog.ScrollArea>
                    <Dialog.Actions>
                        <Button
                            onPress={() => {
                                setPanel("");
                                select(undefined);
                            }}
                        >
                            Done
                        </Button>
                    </Dialog.Actions>
                </Dialog>
            </Portal>
        </LedgerScreen>
    );
}
