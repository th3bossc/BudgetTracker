import { WebRouteFade } from "@/components/common/web-route-fade";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useAuth } from "@/hooks/use-auth";
import Loading from "@/components/common/loading";
import { AuthProvider } from "@/providers/auth-provider";
import { Redirect, Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import { ComponentType, useEffect, useState } from "react";
import { Platform, useColorScheme } from "react-native";
import { configureFonts, useTheme, PaperProvider, MD3LightTheme, MD3DarkTheme } from "react-native-paper";
import "react-native-reanimated";
import { registerTranslation } from "react-native-paper-dates";
import { DATE_PICKER_TRANSLATIONS } from "@/translations/root";
import { PaperThemes } from "@/constants/theme";

const fonts = configureFonts({ config: {
  headlineSmall: { fontSize: 28, lineHeight: 35, fontWeight: "600", letterSpacing: -0.7 },
  headlineLarge: { fontSize: 38, lineHeight: 46, fontWeight: "600", letterSpacing: -1 },
  titleLarge: { fontSize: 21, lineHeight: 28, fontWeight: "600", letterSpacing: -0.35 },
  titleMedium: { fontSize: 16, lineHeight: 23, fontWeight: "600" },
  bodyMedium: { fontSize: 15, lineHeight: 22, letterSpacing: 0.1 },
  labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
}});

const lightTheme = { ...MD3LightTheme, ...PaperThemes.light, fonts };
const darkTheme = { ...MD3DarkTheme, ...PaperThemes.dark, fonts };

registerTranslation('en', DATE_PICKER_TRANSLATIONS.en)

const webScreenLayout = ({ children }: { children: React.ReactNode }) => <WebRouteFade>{children}</WebRouteFade>;

function AppRoutes() {
  const reducedMotion = useReducedMotion();
  const { colors } = useTheme();
  const {user, loading} = useAuth();
  const [route] = useSegments();
  if (loading) return <Loading />;
  if (!user && route && !["login", "register", "oauthredirect"].includes(route)) return <Redirect href="/login" />;
  return <Stack screenLayout={Platform.OS === "web" ? webScreenLayout : undefined} screenOptions={{ headerShown: false, animation: reducedMotion ? "none" : "default", contentStyle: { backgroundColor: colors.background } }} />;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const notificationsSupported = Platform.OS !== "web" && Constants.appOwnership !== "expo";
  const [NotificationBootstrap, setNotificationBootstrap] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (!notificationsSupported) {
      setNotificationBootstrap(null);
      return;
    }

    let isMounted = true;

    void import("@/components/notifications/notification-bootstrap").then((module) => {
      if (isMounted) {
        setNotificationBootstrap(() => module.default);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [notificationsSupported]);

  const theme = scheme === 'dark'
    ? darkTheme
    : lightTheme;
  return (
    <PaperProvider theme={theme}>
      <AuthProvider>
        {NotificationBootstrap ? <NotificationBootstrap /> : null}
        <AppRoutes />
        <StatusBar style="auto" />
      </AuthProvider>
    </PaperProvider>
  );
}
