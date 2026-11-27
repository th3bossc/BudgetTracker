import { useState } from "react";
import Agenda from "@/components/agenda";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityIndicator, Button, Card, IconButton, List, Text, useTheme } from "react-native-paper";
import { useRouter } from "expo-router";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { getMonthKey } from "@/utils/date";
import { formatCurrency } from "@/utils/number";

export default function HomeScreen() {
    const theme = useTheme();
    const router = useRouter();
    const { width, fontScale } = useWindowDimensions();
    const wide = width >= 768 && fontScale < 1.5;
    const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const data = useDashboardData(getMonthKey(month));
    const move = (step: number) => setMonth(current => new Date(current.getFullYear(), current.getMonth() + step, 1));
    const money = (paise: number) => formatCurrency(paise / 100);
    return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <View style={{ flex: 1, width: "100%", maxWidth: 1080, alignSelf: "center", paddingHorizontal: width < 768 ? 16 : 24 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text variant="headlineSmall">Home</Text><IconButton accessibilityLabel="Open settings" icon="cog-outline" onPress={() => router.push("/profile")} />
            </View>
            <ScrollView contentContainerStyle={{ gap: 24, paddingBottom: 24 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <IconButton accessibilityLabel="Previous month" icon="chevron-left" onPress={() => move(-1)} />
                    <Text variant="titleMedium">{month.toLocaleDateString("en-IN", {month: "long", year: "numeric"})}</Text>
                    <IconButton accessibilityLabel="Next month" icon="chevron-right" onPress={() => move(1)} />
                </View>
                <View style={{flexDirection:wide?"row":"column",gap:24}}>
                <View style={{flex:wide?2:undefined,minWidth:0,gap:24}}>
                {data.error ? <Text accessibilityRole="alert">{data.error}</Text> : data.loading ? <ActivityIndicator accessibilityLabel="Loading ledger" /> : <>
                    <Card mode="contained" style={{ borderRadius: 20, backgroundColor: theme.colors.primaryContainer }}><Card.Content style={{gap: 8}}>
                        <Text variant="titleMedium">Net spending</Text>
                        <Text variant="headlineLarge" style={{color:theme.colors.onPrimaryContainer,fontVariant: ["tabular-nums"], fontWeight: "700"}}>{money(data.gross - data.recovery)}</Text>
                        <Text>Gross spend {money(data.gross)} − recoveries {money(data.recovery)}</Text>
                        <Text>Income {money(data.income)} · Investments {money(data.investment)}</Text>
                        {data.cached && <Text>Cached data · awaiting confirmation</Text>}
                    </Card.Content></Card>
                    <View style={{backgroundColor:theme.colors.surface,borderColor:theme.colors.outlineVariant,borderWidth:1,borderRadius:16,padding:16,gap:8}}><Text variant="titleLarge">Recent activity</Text>
                    {data.compacted ? <Text>This month is compacted. Restore the backup for individual transactions.</Text> : data.recent.length === 0 && <Text>No transactions in this month.</Text>}
                    {data.recent.map(row => <List.Item key={row.family + row.id} title={row.title} description={new Date(row.time).toLocaleDateString("en-IN")} right={() => <Text>{row.family === "incomes" ? "+" : "−"}{money(row.amount)}</Text>} />)}</View>
                </>}
                </View><View style={{flex:wide?1:undefined,minWidth:0,alignSelf:"stretch"}}><View style={{backgroundColor:theme.colors.surface,borderRadius:16,padding:16,borderWidth:1,borderColor:theme.colors.outlineVariant}}><Agenda compact/></View></View></View>
            </ScrollView>
            <Button mode="contained" icon="plus" contentStyle={{minHeight: 48}} style={{ marginVertical: 8 }} onPress={() => router.push("/expense/create")}>Add expense</Button>
        </View>
    </SafeAreaView>;
}
