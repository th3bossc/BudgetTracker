import { useEffect,useState } from "react";
import { View } from "react-native";
import { Text,List } from "react-native-paper";
import { useAuth } from "@/hooks/use-auth";
import { watchAgenda,type Schedule } from "@/services/schedules";
import { dateKey } from "@/utils/reminders";
import { localDate,nextDue } from "@/utils/schedules";
import { projection,type Movement } from "@/utils/bank-ledger";
import { toPaise } from "@/utils/month-report";
import { formatCurrency } from "@/utils/number";
import type { BankAccount,PaymentMethod } from "@/types/schema";
export default function Projections({accounts,methods,movements}:{accounts:BankAccount[];methods:PaymentMethod[];movements:Movement[]}){
    const today=dateKey(new Date()),uid=useAuth().user?.uid;
    const [schedules,setSchedules]=useState<Schedule[]>(),[error,setError]=useState(false);
    useEffect(()=>uid?watchAgenda(uid,today,false,setSchedules,()=>setError(true)):undefined,[uid,today]);
    if(error || !schedules)return <Text>{error?"Projection unavailable.":"Loading projection…"}</Text>;
    const horizon=localDate(today);horizon.setDate(horizon.getDate()+30);const end=dateKey(horizon);
    const planned:Movement[]=[];
    for(const item of schedules){
        if(item.next<today)continue;
        const template=item.template;
        const method=methods.find(row=>row.id===(template.paymentMethod as {id?:string})?.id);
        const bank=item.kind==="expenses"?(method?.isCreditCard?undefined:method?.bankAccount?.id):(template.bankAccount as {id?:string})?.id;
        if(!bank || !["monthly","weekly"].includes(item.cadence) || !(item.anchorDay>=1 && item.anchorDay<=31))continue;
        for(let day=item.next;day<=end;day=nextDue(day,item.cadence,item.anchorDay)){
            planned.push({id:item.kind+"/"+item.id+"_"+day,bank,day,paise:toPaise(template.amount)*(item.kind==="incomes"?1:-1),label:item.title});
        }
    }
    return <View style={{gap:8}}><Text variant="titleLarge">30-day bank projection</Text><Text>End-of-day balances through {end}. Overdue unconfirmed entries are excluded.</Text>
    {accounts.map(account=>{const forecast=projection(account.openingBalance,account.id,today,end,movements,planned);
        return <List.Accordion key={account.id} title={account.name} description={"Closing "+formatCurrency(forecast.closing/100)}>
            <Text>Today {formatCurrency(forecast.start/100)} · Lowest {formatCurrency(forecast.lowest/100)} on {forecast.lowestDay}</Text>
            {forecast.rows.map(row=><List.Item key={row.id} title={row.label} description={row.day+" · "+formatCurrency(row.paise/100)}/>)}
        </List.Accordion>;
    })}</View>;
}
