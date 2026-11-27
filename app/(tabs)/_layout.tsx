import { useReducedMotion } from "@/hooks/use-reduced-motion";
import Loading from "@/components/common/loading";
import { useAuth } from "@/hooks/use-auth";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Redirect, Tabs } from "expo-router";
import { useTheme } from "react-native-paper";

export default function TabLayout() {
    const reducedMotion = useReducedMotion();
    const theme = useTheme();
    const { loading, user } = useAuth();

    if (loading) {
        return <Loading />
    }

    if (!user) {
        return <Redirect href='/login' />
    }

    return (
        <Tabs
            screenOptions={{
                headerShown: false,
                animation: reducedMotion ? "none" : "fade",
                transitionSpec: reducedMotion ? undefined : { animation: "timing", config: { duration: 150 } },
                sceneStyle: { backgroundColor: theme.colors.background },

                tabBarActiveTintColor: theme.colors.primary,
                tabBarInactiveTintColor: theme.colors.onSurfaceVariant,

                tabBarStyle: {
                    backgroundColor: theme.colors.surface,
                    borderTopColor: theme.colors.outlineVariant,
                    height: 72,
                    paddingTop: 9,
                    paddingBottom: 8,
                    elevation: 0,
                    borderTopWidth: 1,
                },

                tabBarLabelStyle: {
                    fontWeight: '600',
                    fontSize: 12,
                    marginTop: 2,
                }

            }}
        >
            <Tabs.Screen
                name="home"
                options={{
                    title: "Home",
                    tabBarIcon: ({ color, size }) => (
                        <MaterialCommunityIcons
                            name="view-dashboard"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="data-sources"
                options={{
                    href: null,
                    title: "Data Sources",
                    tabBarIcon: ({ color, size }) => (
                        <MaterialCommunityIcons
                            name="database-outline"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="expenses"
                options={{
                    href: null,
                }}
            />

            <Tabs.Screen
                name="incomes"
                options={{
                    href: null,
                }}
            />

            <Tabs.Screen
                name="investments"
                options={{
                    href: null,
                }}
            />

            <Tabs.Screen
                name="ious"
                options={{
                    href: null,
                }}
            />

            <Tabs.Screen
                name="transfers"
                options={{
                    href: null,
                }}
            />

            <Tabs.Screen
                name="bank-accounts"
                options={{
                    href: null,
                }}
            />

            <Tabs.Screen
                name="finances"
                options={{
                    href: null,
                    title: "Finances",
                    tabBarIcon: ({ color, size }) => (
                        <MaterialCommunityIcons
                            name="abacus"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="credit-card-payments"
                options={{
                    href: null,
                }}
            />
            <Tabs.Screen name="activity" options={{ title: "Activity", tabBarIcon: ({color,size}) => <MaterialCommunityIcons name="format-list-bulleted" color={color} size={size}/> }}/>
            <Tabs.Screen name="plan" options={{ title: "Plan", tabBarIcon: ({color,size}) => <MaterialCommunityIcons name="calendar-month-outline" color={color} size={size}/> }}/>
            <Tabs.Screen name="accounts" options={{ title: "Accounts", tabBarIcon: ({color,size}) => <MaterialCommunityIcons name="bank-outline" color={color} size={size}/> }}/>
        </Tabs>
    );
}
