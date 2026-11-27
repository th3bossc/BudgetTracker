import { useEffect } from "react";
import { Alert,AppState, InteractionManager } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useAuth } from "@/hooks/use-auth";
import { initializeNotifications, notificationsSupported, notificationRoute, reconcile, watchPreferences,watchReminderInputs } from "@/services/notification-service";
import type { Preferences } from "@/utils/reminders";

export default function NotificationBootstrap() {
    const { user, loading } = useAuth();
    useEffect(() => {
        if (loading || !notificationsSupported) return;
        const uid = user?.uid;
        let prefs: Preferences | undefined;
        let stop: (() => void) | undefined;
        let stopInputs: (()=>void)|undefined;
        let live=true;
        const fail = () => console.warn("Could not refresh reminders");
        const refresh = () => { if (!uid || prefs) void reconcile(uid,prefs).catch(fail); };
        const task = InteractionManager.runAfterInteractions(() => {
            void initializeNotifications().catch(fail);
            if (uid) {
                stop = watchPreferences(uid, value => {prefs=value;stopInputs?.();stopInputs=watchReminderInputs(uid,value,refresh,fail);refresh();},fail);
                const noticeKey="reminder-controls-v1/"+uid;
                void AsyncStorage.getItem(noticeKey).then(seen=>{
                    if(seen || !live)return;
                    Alert.alert("You control your reminders","Choose which check-ins and deadlines to enable in Settings.",[{text:"Later"},{text:"Open settings",onPress:()=>router.push("/profile/reminders" as never)}]);
                    return AsyncStorage.setItem(noticeKey,"1");
                }).catch(fail);
            }
            else refresh();
        });
        const foreground = AppState.addEventListener("change", state => { if (state==="active") refresh(); });
        let handled: string | undefined;
        const open = (response: Notifications.NotificationResponse) => {
            const route = notificationRoute(response);
            const key = response.notification.request.identifier;
            if (route && key !== handled) {handled=key; router.push(route as never); Notifications.clearLastNotificationResponse();}
        };
        const taps = Notifications.addNotificationResponseReceivedListener(open);
        const last = Notifications.getLastNotificationResponse();
        if (uid && last) open(last);
        return () => {live=false;task.cancel();stop?.();stopInputs?.();foreground.remove();taps.remove();};
    },[user?.uid,loading]);
    return null;
}
