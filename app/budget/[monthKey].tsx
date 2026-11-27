import {saveBudgetDraft} from "@/services/budget-draft";
import BudgetCopy from "@/components/budget-copy";
import Loading from "@/components/common/loading";
import { useBulkCategoryBudgets } from "@/hooks/use-bulk-category-budgets";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback,useState } from "react";
import { FlatList, View } from "react-native";
import {
  Appbar,
  Button,
  Divider,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

export default function BulkBudgetEditPage() {
    const theme = useTheme();
    const router = useRouter();

  const { monthKey } = useLocalSearchParams<{ monthKey: string }>();

    const {
        rows,
        updateAmount,
        loading,
        noCategories,
    } = useBulkCategoryBudgets(monthKey);

    const [error,setError]=useState(""),[saving,setSaving]=useState(false);
    const handleSave = useCallback(async () => {
        if(rows.some(row=>row.amount.trim() && (!Number.isFinite(Number(row.amount)) || Number(row.amount)<0))) {setError("Enter a non-negative limit for each row.");return;}
        setSaving(true);setError("");
        try{
        await saveBudgetDraft(monthKey,false,rows.map(row=>({...row,id:row.categoryId,name:row.categoryName})));
        if(router.canGoBack())router.back();else router.replace("/plan");
        }catch(e){setError(e instanceof Error?e.message:"Could not save budgets.");}finally{setSaving(false);}
    }, [rows, router, monthKey]);

    const textChangeHandler = useCallback((categoryId: string) => (text: string) => updateAmount(categoryId, text), [updateAmount]);

    if (loading) {
        return <Loading />
    }

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
            <Appbar.Header statusBarHeight={0}>
                <Appbar.BackAction onPress={() => router.back()} />
                <Appbar.Content title="Edit Category Budgets" />
            </Appbar.Header>

            <FlatList
                contentContainerStyle={{ padding: 16, paddingBottom: 96, gap: 16 }}
                ListHeaderComponent={<BudgetCopy month={monthKey} method={false} rows={rows.map(row=>({id:row.categoryId,name:row.categoryName,amount:row.amount}))} update={updateAmount}/>}
                data={rows}
                keyExtractor={(item) => item.categoryId}
                renderItem={({ item }) => (
                    <View>
                        <Text variant="bodyMedium">
                            {item.categoryName}
                        </Text>

                        <TextInput
                            value={item.amount}
                            onChangeText={textChangeHandler(item.categoryId)}
                            keyboardType="numeric"
                            mode="outlined"
                            placeholder="Set monthly budget"
                        />
                    </View>
                )}
                ListEmptyComponent={
                    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 60 }}>
                        <Text variant="titleMedium">
                            No categories found
                        </Text>
                        <Text variant="bodyMedium" style={{ opacity: 0.6, textAlign: 'center', marginTop: 8 }}>
                            Add categories first before setting budgets.
                        </Text>
                    </View>
                }
                ListFooterComponent={
                    noCategories
                        ? null
                        : <>
                            <Divider style={{ marginVertical: 20 }} />

                            {!!error && <Text accessibilityRole="alert">{error}</Text>}
                            <Button disabled={saving}
                                mode="contained"
                                onPress={handleSave}
                            >
                                Save Budgets for {monthKey}
                            </Button>
                        </>
                }
            />
        </SafeAreaView>
    );
}
