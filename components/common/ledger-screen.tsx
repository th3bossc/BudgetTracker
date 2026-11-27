import { ReactNode } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text, useTheme } from "react-native-paper";

export default function LedgerScreen({
    title,
    action,
    children,
}: {
    title: string;
    action?: ReactNode;
    children: ReactNode;
}) {
    const { colors } = useTheme();
    const { width } = useWindowDimensions();
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                    width: "100%",
                    maxWidth: 1080,
                    alignSelf: "center",
                    paddingHorizontal: width < 768 ? 16 : 24,
                    paddingTop: width < 768 ? 18 : 30,
                    paddingBottom: 32,
                    gap: 16,
                }}
            >
                <View
                    style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 8,
                    }}
                >
                    <Text accessibilityRole="header" variant="headlineSmall">
                        {title}
                    </Text>
                    {action}
                </View>
                <View style={{backgroundColor: colors.surface, padding: width < 768 ? 14 : 22, borderRadius: 18,
                    borderWidth: 1, borderColor: colors.outlineVariant, gap: 12, minWidth: 0}}>
                    {children}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
