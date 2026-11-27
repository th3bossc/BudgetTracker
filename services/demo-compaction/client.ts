import { digestStringAsync,CryptoDigestAlgorithm,randomUUID } from "expo-crypto";
import { auth,demoCompactionEnabled } from "../firebase";
import { loopbackStore } from "./store.mjs";
import { createEngine } from "./engine.mjs";

export function demoMonth(uid:string,month:string) {
    const guard=()=>{
        if(!demoCompactionEnabled || auth.app.options.projectId!=="demo-budgettracker" || !auth.currentUser || auth.currentUser.uid!==uid)throw new Error("Signed-in demo emulator session required.");
        return auth.currentUser;
    };
    guard();
    const store=loopbackStore(uid,async()=>{
        const token=await guard().getIdTokenResult();
        if(token.claims.compactionWorker!==true)throw new Error("Use a seeded compaction demo account.");
        guard();return token.token;
    });
    return createEngine(store,month,{hash:(text:string)=>digestStringAsync(CryptoDigestAlgorithm.SHA256,text),uuid:randomUUID});
}
