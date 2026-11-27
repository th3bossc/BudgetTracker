import assert from "node:assert/strict";
import { initializeApp,deleteApp } from "firebase/app";
import { getFirestore,connectFirestoreEmulator,doc,setDoc,updateDoc,deleteDoc,getDoc,terminate } from "firebase/firestore";
const uid="lock-"+Date.now(),clients=["first","old","other"].map(name=>{
    const app=initializeApp({projectId:"demo-budgettracker",apiKey:"demo",appId:"demo"},name);
    const db=getFirestore(app);connectFirestoreEmulator(db,"127.0.0.1",8180,{mockUserToken:{sub:name==="other"?"another-user":uid}});return {app,db};
});
const [first,old,other]=clients.map(client=>client.db);
const ref=(db,family,id)=>doc(db,"users",uid,family,id);
const may={date:new Date(2026,4,10),monthKey:"2026-05"},june={date:new Date(2026,5,10),monthKey:"2026-06"};
const lock=ref(first,"maintenance","active");
const state={phase:"backup",operation:"fixture-first-operation",month:"2026-05",start:new Date(2026,4,1),end:new Date(2026,5,1)};
const denied=async work=>assert.rejects(work,error=>error.code==="permission-denied");
await setDoc(ref(old,"expenses","may"),may);await setDoc(ref(old,"expenses","june"),june);
await setDoc(lock,state);
await denied(setDoc(ref(old,"maintenance","active"),{...state,operation:"fixture-second-operation"}));
await denied(updateDoc(ref(old,"expenses","may"),june));
await denied(updateDoc(ref(old,"expenses","june"),may));
await denied(updateDoc(ref(old,"expenses","june"),{date:may.date}));
await denied(deleteDoc(ref(old,"expenses","may")));
await denied(setDoc(ref(old,"ious","fixture"),{amountLeft:1}));
await denied(setDoc(ref(old,"monthlySummaries","2026-05"),{pretend:true}));
await denied(getDoc(ref(other,"expenses","may")));
await setDoc(ref(old,"expenses","june-2"),june);
await deleteDoc(lock);await updateDoc(ref(old,"expenses","may"),{amount:1});
for(const {app,db} of clients){await terminate(db);await deleteApp(app);}
console.log("Passed: lock conflict, backdated move in/out, stale month key, old-client deletion, dependency freeze, unrelated June write, cross-user denial and cancellation.");
