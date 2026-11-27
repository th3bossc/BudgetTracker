import { useEffect,useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { Button,Card,Text } from "react-native-paper";
import { useAuth } from "@/hooks/use-auth";
import { resolveOccurrence, watchAgenda, type Schedule } from "@/services/schedules";
import { dateKey } from "@/utils/reminders";
import { formatCurrency } from "@/utils/number";
export default function Agenda({compact=false}:{compact?:boolean}){
    const uid=useAuth().user?.uid,today=dateKey(new Date());
    const [rows,setRows]=useState<Schedule[]>(),[error,setError]=useState(""),[review,setReview]=useState(""),[busy,setBusy]=useState(false);
    useEffect(()=>{setRows(undefined);setError("");return uid?watchAgenda(uid,today,compact,setRows,()=>setError("Agenda unavailable.")):undefined;},[uid,today,compact]);
    async function resolve(row:Schedule,action:"record"|"skip"){setBusy(true);try{await resolveOccurrence(row,action);setReview("");setError("");}catch(failure){setError(failure instanceof Error?failure.message:"Could not update occurrence.");}finally{setBusy(false);}}
    return <View style={{gap:8}}><Text variant="titleLarge">Upcoming</Text><Text>Next 30 days from today · {today}</Text>
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
    {!compact && <Button icon="repeat" mode="outlined" onPress={()=>router.push("/schedule/pick" as never)}>Schedule repeat</Button>}
    {rows?.length===0 && <Text>No upcoming entries.</Text>}
    {rows?.map(row=><Card key={row.id}><Card.Content><Text variant="titleMedium">{row.title} · {formatCurrency(row.template.amount)}</Text><Text>{row.next<today?"Overdue · ":""}{row.next} · {row.cadence}</Text>
        {!compact && (review===row.id?<><Button disabled={busy} onPress={()=>resolve(row,"record")}>Confirm entry dated {row.next}</Button><Button disabled={busy} onPress={()=>resolve(row,"skip")}>Skip this occurrence</Button><Button onPress={()=>setReview("")}>Cancel</Button></>:<Button onPress={()=>setReview(row.id)}>Review occurrence</Button>)}
    {!compact && <Button onPress={()=>router.push({pathname:"/schedule/create",params:{scheduleId:row.id}})}>Edit future occurrences</Button>}
    </Card.Content></Card>)}</View>;
}
