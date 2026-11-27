import {onSnapshot} from "firebase/firestore";
import {useAuth} from "@/hooks/use-auth";
import {useClosingOverview} from "@/hooks/use-closing-overview";
import {checkpointRef,type CheckpointState} from "@/services/account-checkpoints";
import { useEffect,useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
    ActivityIndicator,
    Button,
    Divider,
    List,
    Text,
} from "react-native-paper";
import LedgerScreen from "@/components/common/ledger-screen";
import { useBankAccountsData } from "@/hooks/use-bank-accounts-data";
import { useCreditCardData } from "@/hooks/use-credit-card-data";
import { formatCurrency } from "@/utils/number";
import { getMonthKey } from "@/utils/date";

function open(kind: string, id: string) {
    router.push({ pathname: "/account/[id]" as never, params: { id, kind } });
}
type Balances={banks:{id:string;name:string;currentBalance:number}[];cards:{id:string;name:string;liabilityBalance:number}[];loading:boolean;error?:string};
function LegacyAccounts(){
    const month=getMonthKey(new Date()),banks=useBankAccountsData(month),cards=useCreditCardData(month);
    return <AccountList banks={banks.accounts} cards={cards.visibleCreditCards} loading={banks.loading||cards.loading} error={banks.archiveError||cards.archiveError}/>;
}
function BoundedAccounts({uid,state}:{uid:string;state:CheckpointState}){
    const result=useClosingOverview(uid,state);
    return <AccountList banks={result?.value?.banks.map(row=>({...row,currentBalance:row.balance}))??[]} cards={result?.value?.cards.map(row=>({...row,liabilityBalance:row.balance}))??[]} loading={!result?.value} error={result?.error}/>;
}
export default function Accounts(){
    const uid=useAuth().user?.uid;
    const [state,setState]=useState<{uid:string;data?:CheckpointState;error?:string}>();
    useEffect(()=>uid?onSnapshot(checkpointRef(uid),{includeMetadataChanges:true},snap=>{
        if(!snap.metadata.fromCache)setState({uid,data:snap.exists()?snap.data() as CheckpointState:undefined});
    },e=>setState({uid,error:e.message})):undefined,[uid]);
    const { card } = useLocalSearchParams<{ card?: string }>();
    useEffect(() => {
        if (card) {
            router.setParams({ card: undefined });
            open("card", card);
        }
    }, [card]);
    if(!uid||!state||state.uid!==uid)return <ActivityIndicator accessibilityLabel="Loading accounts"/>;
    if(state.error)return <LedgerScreen title="Accounts"><Text accessibilityRole="alert">{state.error}</Text></LedgerScreen>;
    if(!state.data)return <LegacyAccounts/>;
    if(state.data.phase!=="ready")return <LedgerScreen title="Accounts"><Text>Closing balances need rebuilding.</Text><Button onPress={()=>router.push("/profile/storage")}>Open Data &amp; storage</Button></LedgerScreen>;
    return <BoundedAccounts uid={uid} state={state.data}/>;
}
function AccountList({banks,cards,loading,error}:Balances){
    return (
        <LedgerScreen
            title="Accounts"
            action={
                <Button
                    mode="contained"
                    icon="plus"
                    onPress={() => router.push("/bank-account/create")}
                >
                    Add account
                </Button>
            }
        >
            <Text variant="titleMedium">Bank accounts</Text>
            {error ? (
                <Text accessibilityRole="alert">{error}</Text>
            ) : loading ? (
                <ActivityIndicator />
            ) : banks.length ? (
                banks.map((bank) => (
                    <List.Item
                        accessibilityRole="button"
                        key={bank.id}
                        title={bank.name}
                        titleNumberOfLines={2}
                        description={formatCurrency(bank.currentBalance)}
                        left={(p) => <List.Icon {...p} icon="bank-outline" />}
                        right={(p) => <List.Icon {...p} icon="chevron-right" />}
                        onPress={() => open("bank", bank.id)}
                    />
                ))
            ) : (
                <Text>No bank accounts yet.</Text>
            )}
            <Divider />
            <Text variant="titleMedium">Credit cards</Text>
            {error ? (
                <Text accessibilityRole="alert">{error}</Text>
            ) : loading ? (
                <ActivityIndicator />
            ) : cards.length ? (
                cards.map((card) => (
                    <List.Item
                        accessibilityRole="button"
                        key={card.id}
                        title={card.name}
                        titleNumberOfLines={2}
                        description={
                            formatCurrency(Math.abs(card.liabilityBalance)) +
                            (card.liabilityBalance < 0
                                ? " credit"
                                : " outstanding")
                        }
                        left={(p) => (
                            <List.Icon {...p} icon="credit-card-outline" />
                        )}
                        right={(p) => <List.Icon {...p} icon="chevron-right" />}
                        onPress={() => open("card", card.id)}
                    />
                ))
            ) : (
                <Text>No credit cards yet.</Text>
            )}
            <Button
                style={{ alignSelf: "flex-start" }}
                onPress={() => router.push("/payment-method/create")}
            >
                Add payment method
            </Button>
        </LedgerScreen>
    );
}
