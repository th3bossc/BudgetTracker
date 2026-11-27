import {synchronizedListener} from "@/services/ledger-listener";
import { useEffect,useState } from "react";
import { collection,onSnapshot } from "firebase/firestore";
import { useAuth } from "./use-auth";
import { db } from "@/services/firebase";
import type { ArchiveReport } from "@/utils/archived-months";

const empty=new Map<string,ArchiveReport>();
export function useArchivedMonths(){
    const uid=useAuth().user?.uid;
    const [state,setState]=useState<{uid:string;reports:Map<string,ArchiveReport>;error?:string}>();
    useEffect(()=>{
        if(!uid)return;
        return synchronizedListener<Map<string,ArchiveReport>>(db,receive=>onSnapshot(collection(db,"users",uid,"monthlySummaries"),{includeMetadataChanges:true},snapshot=>{
            if(snapshot.metadata.fromCache)return;
            const reports=new Map<string,ArchiveReport>();
            for(const document of snapshot.docs){
                const report=document.get("report");
                if(report?.version!==1 || report.currency!=="INR" || report.month!==document.id || !report.bankFlow || !report.cardDelta || !report.bankDelta){
                    setState({uid,reports:empty,error:"Unsupported monthly summary. Balances unavailable."});return;
                }
                reports.set(document.id,report);
            }
            receive(reports);
        },()=>setState({uid,reports:empty,error:"Cannot verify monthly summaries."})),reports=>setState({uid,reports}));
    },[uid]);
    const current=state?.uid===uid?state:undefined;
    return {reports:current?.reports??empty,pending:!current || !!current.error,error:current?.error};
}
