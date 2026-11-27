import { useEffect,useState } from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router,useLocalSearchParams } from "expo-router";
import { Appbar,Text,TextInput,Button } from "react-native-paper";
import { Dropdown } from "@/components/form-fields/keyboard-aware-dropdown";
import { useFinanceConfig } from "@/hooks/use-finance-config";
import { doc,getDoc } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/hooks/use-auth";
import { repaymentKey,recordRepayment } from "@/services/iou-service";
import { dateKey } from "@/utils/reminders";
export default function Repay(){
    const {id}=useLocalSearchParams<{id:string}>(),uid=useAuth().user?.uid;
    const config=useFinanceConfig();const [amount,setAmount]=useState(""),[date,setDate]=useState(dateKey(new Date())),[target,setTarget]=useState(""),[key,setKey]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
    useEffect(()=>{if(!id||!uid)return;let live=true;setKey(repaymentKey());void getDoc(doc(db,"users",uid,"ious",id)).then(snap=>{if(live && snap.exists())setAmount(String(snap.get("amountLeft")));}).catch(()=>live && setError("Could not load IOU."));return()=>{live=false;};},[id,uid]);
    async function save(){setBusy(true);try{
        if(!target || date>dateKey(new Date()))throw new Error("Select a destination and a repayment date through today.");
        const [destination,...rest]=target.split("/");
        await recordRepayment({iouId:id,key,date,amount:Number(amount),destination:destination as "bankAccounts"|"paymentMethods",destinationId:rest.join("/")});
        router.back();
    }catch(failure){setError(failure instanceof Error?failure.message:"Could not record repayment.");}finally{setBusy(false);}}
    return <SafeAreaView style={{flex:1}}><Appbar.Header><Appbar.BackAction onPress={()=>router.back()}/><Appbar.Content title="Record repayment"/></Appbar.Header>
    <ScrollView contentContainerStyle={{maxWidth:560,width:"100%",alignSelf:"center",padding:16,gap:16}}>
        <TextInput autoFocus label="Amount received (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad"/>
        <TextInput label="Received on (YYYY-MM-DD)" value={date} onChangeText={setDate}/>
        <Dropdown label="Received into" value={target} onSelect={value=>value&&setTarget(value)} options={[...config.activeBankAccounts.map(bank=>({label:bank.name+" (bank)",value:"bankAccounts/"+bank.id})),...config.activePaymentMethods.filter(method=>method.isCreditCard).map(card=>({label:card.name+" (card)",value:"paymentMethods/"+card.id}))]}/>
        {!!error && <Text accessibilityRole="alert">{error}</Text>}<Button mode="contained" disabled={busy||!key} onPress={save}>Record repayment</Button>
    </ScrollView></SafeAreaView>;
}
