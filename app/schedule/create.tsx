import { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { Appbar,Button,SegmentedButtons,Text,TextInput } from "react-native-paper";
import { router,useLocalSearchParams } from "expo-router";
import { createSchedule,type TemplateKind } from "@/services/schedules";
import { dateKey } from "@/utils/reminders";
import type { Cadence } from "@/utils/schedules";
export default function CreateSchedule(){
    const {kind,id}=useLocalSearchParams<{kind:TemplateKind;id:string}>();
    const [first,setFirst]=useState(dateKey(new Date())),[cadence,setCadence]=useState<Cadence>("monthly"),[busy,setBusy]=useState(false),[error,setError]=useState("");
    async function save(){setBusy(true);try{await createSchedule(kind,id,first,cadence);router.back();}catch(failure){setError(failure instanceof Error?failure.message:"Could not create schedule.");}finally{setBusy(false);}}
    return <SafeAreaView style={{padding:16,gap:16,width:"100%",maxWidth:560,alignSelf:"center"}}><Appbar.Header><Appbar.BackAction onPress={()=>router.back()}/><Appbar.Content title="Schedule repeat"/></Appbar.Header>
        <Text>Use this entry’s amount and accounts as a template. Nothing is recorded until you confirm an occurrence in Plan.</Text>
        <TextInput label="First due date (YYYY-MM-DD)" value={first} onChangeText={setFirst}/>
        <SegmentedButtons value={cadence} onValueChange={value=>setCadence(value as Cadence)} buttons={[{value:"weekly",label:"Weekly"},{value:"monthly",label:"Monthly"}]}/>
        {!!error && <Text accessibilityRole="alert">{error}</Text>}<Button mode="contained" disabled={busy} onPress={save}>Create schedule</Button></SafeAreaView>;
}
