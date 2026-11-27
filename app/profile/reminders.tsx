import { useEffect, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Appbar, Button, Card, Chip, List, Switch, Text, TextInput } from "react-native-paper";
import * as Notifications from "expo-notifications";
import { useAuth } from "@/hooks/use-auth";
import { notificationsSupported, requestNotificationPermissions, savePreferences, watchPreferences } from "@/services/notification-service";
import { dateKey, frequencies, occurrences, type Family, type Preferences, type Timing } from "@/utils/reminders";

const families = [["ious","IOU check-ins"],["cards","Card usage check-ins"],["deadlines","Card payment deadlines"],["scheduled","Scheduled transactions"]] as const;
export default function ReminderSettings() {
    const uid = useAuth().user?.uid;
    const [prefs,set] = useState<Preferences>();
    const [source,setSource] = useState<Preferences>();
    const [error,setError] = useState("");
    const [blocked,setBlocked] = useState(false);
    const [saving,setSaving] = useState(false);
    useEffect(() => {
        set(undefined); setSource(undefined);
        if (!uid) return;
        return watchPreferences(uid, value => {setSource(value); set(current => current ?? value);}, () => setError("Could not load preferences."));
    },[uid]);
    useEffect(()=>{if(notificationsSupported) void Notifications.getPermissionsAsync().then(status=>setBlocked(!status.granted && !status.canAskAgain)).catch(()=>{});},[]);
    const update = (family: Family, patch: Partial<Timing>) => set(current => current && ({...current,[family]:{...current[family],...patch}}));
    async function save() {
        if (!uid || !prefs || !source) return;
        setError(""); setSaving(true);
        try {
            for (const [family] of families) {
                const timing = prefs[family];
                if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timing.time) || !Number.isInteger(timing.day) || timing.day < 1 || timing.day > 31 || !timing.leads.length) throw new Error("Enter a valid time (HH:MM), month day (1–31), and at least one lead time.");
            }
            if (notificationsSupported && !prefs.paused && families.some(([family])=>prefs[family].enabled && (!source[family].enabled || source.paused))) setBlocked(!(await requestNotificationPermissions()));
            await savePreferences(uid,prefs); router.back();
        } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save reminders."); }
        finally {setSaving(false);}
    }
    return <SafeAreaView style={{flex:1}}><Appbar.Header><Appbar.BackAction onPress={()=>router.back()}/><Appbar.Content title="Reminders"/></Appbar.Header>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:16,width:"100%",maxWidth:560,alignSelf:"center"}}>
        <Text>{notificationsSupported ? "Choose what this device reminds you about." : "Edit account preferences here. Delivery requires a supported native build."}</Text>
        {blocked && <Button onPress={()=>void Linking.openSettings()}>Blocked by device settings · open settings</Button>}
        {prefs && <><List.Item title="Pause all reminders" right={()=> <Switch accessibilityLabel="Pause all reminders" value={prefs.paused} onValueChange={paused=>set({...prefs,paused})}/>}/>
        {families.map(([family,label])=>{
            const timing = prefs[family];
            const next = occurrences(timing,new Date())[0];
            const deadline = family==="deadlines" || family==="scheduled";
            return <Card key={family}><Card.Content style={{gap:12}}>
            <List.Item title={label} right={()=> <Switch accessibilityLabel={label} value={timing.enabled} onValueChange={enabled=>update(family,{enabled})}/>}/>
            {timing.enabled && <>
                {deadline ? <><Text>Notify before the due date</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:4}}>{[0,1,3,7].map(lead=><Chip key={lead} selected={timing.leads.includes(lead)} onPress={()=>update(family,{leads:timing.leads.includes(lead)?timing.leads.filter(value=>value!==lead):[...timing.leads,lead]})}>{lead===0?"On due date":lead+" days"}</Chip>)}</View></> : <>
                <View style={{flexDirection:"row",flexWrap:"wrap",gap:4}}>{frequencies.map(frequency=><Chip key={frequency} selected={timing.frequency===frequency} onPress={()=>update(family,{frequency,anchor:dateKey(new Date())})}>{frequency}</Chip>)}</View>
                {["weekly","fortnightly"].includes(timing.frequency) && <View style={{flexDirection:"row",flexWrap:"wrap",gap:4}}>{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((label,weekday)=><Chip key={label} selected={timing.weekday===weekday} onPress={()=>update(family,{weekday,anchor:dateKey(new Date())})}>{label}</Chip>)}</View>}
                {timing.frequency==="monthly" && <TextInput label="Day of month (1–31)" keyboardType="numeric" value={String(timing.day || "")} onChangeText={value=>update(family,{day:Number(value)})}/>}
                </>}
                <TextInput label="Local time (HH:MM)" value={timing.time} onChangeText={time=>update(family,{time})}/>
                {!deadline && next && <Text>{timing.frequency} · Next {next.toLocaleString()} if matching items exist</Text>}
            </>}
            </Card.Content></Card>;
        })}
        <Button mode="contained" loading={saving} disabled={saving} onPress={save}>Save reminders</Button></>}
        {!!error && <Text accessibilityRole="alert">{error}</Text>}
    </ScrollView></SafeAreaView>;
}
