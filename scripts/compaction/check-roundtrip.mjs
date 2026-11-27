import assert from "node:assert/strict";
import { seedGoldenMonth } from "./golden-fixture.mjs";
import { mkdtemp,readFile,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { emulatorStore,fields,unpack } from "./emulator-store.mjs";
import { operations } from "./operations.mjs";
import { rawMonth,readMonth } from "./month-report.mjs";
import { rawOnly,archivedCardCharges,archivedBankMovements } from "../../utils/archived-months.ts";

const uid="roundtrip-"+randomUUID(), month="2024-02", store=emulatorStore(uid), ordinary=emulatorStore(uid,false);
const run=()=>operations(uid,month);
const temp=await mkdtemp(join(tmpdir(),"budgettracker-demo-"));
const backup=join(temp,"month.json"),bad=join(temp,"invalid.json");
try {
    await seedGoldenMonth(store,month);
    const original=await rawMonth(store,month);
    const expense=original.find(row=>row.id==="purchase").fields;
    const retained=["ious","repayments","creditCardPayments","budgets","paymentChannelBudgets","statements","reconciliations"];
    async function retainedDocs(){return Promise.all(retained.map(family=>store.list(family)));}
    const kept=await retainedDocs();
    async function verify(stage){
        const report=await readMonth(store,month);
        const frozen=await store.get("monthlySummaries",month);
        const reports=new Map(frozen?[[month,unpack(frozen.fields).report]]:[]);
        const raw=rawOnly((await rawMonth(store,month)).map(row=>({...unpack(row.fields),family:row.collection})),reports);
        const liveCard=raw.filter(row=>row.paymentMethod?.id==="card").reduce((sum,row)=>sum+Math.round(row.amount*100),0);
        assert.equal(liveCard+archivedCardCharges(reports.values(),"card")*100,120000);
        const liveBank=raw.reduce((sum,row)=>sum+(row.family==="incomes"?1:row.paymentMethod?.id==="debit"?-1:0)*Math.round(row.amount*100),0);
        assert.equal(liveBank+archivedBankMovements(reports.values()).reduce((sum,row)=>sum+row.paise,0),0);
        const recoveries=(await store.list("repayments")).map(row=>unpack(row.fields)).filter(row=>row.monthKey===month);
        const payments=(await store.list("creditCardPayments")).map(row=>unpack(row.fields)).filter(row=>row.monthKey===month);
        const bank=unpack((await store.get("bankAccounts","bank")).fields).openingBalance*100+(report.bankDelta.bank??0)
            +recoveries.filter(row=>row.destination==="bankAccounts"&&row.destinationId==="bank").reduce((sum,row)=>sum+row.amountPaise,0)
            -payments.reduce((sum,row)=>sum+row.amount*100,0);
        const liability=report.cardDelta.card-payments.reduce((sum,row)=>sum+row.amount*100,0);
        const net=report.totals.expenses.paise-recoveries.reduce((sum,row)=>sum+row.amountPaise,0);
        assert.deepEqual([bank,liability,net],[980000,70000,90000]);
        assert.deepEqual(report.breakdown,{category:{food:120000},paymentMethod:{card:120000},source:{salary:50000},investmentType:{fund:50000}});
        assert.deepEqual(report.totals,{expenses:{count:53,paise:120000},incomes:{count:1,paise:50000},investments:{count:1,paise:50000}});
        assert.deepEqual(report.linkedExpenses,{purchase:{category:"food",method:"card"}});
        assert.deepEqual(report.recoveryAtCutover,{category:{food:30000},paymentMethod:{card:30000}});
        assert.equal(report.limits["category/food"],150000);
        assert.equal(report.limits["method/card"],200000);
        assert.deepEqual(await retainedDocs(),kept);
        console.log(stage+": bank ₹"+bank/100+", card liability ₹"+liability/100+", net spend ₹"+net/100);
        return report;
    }
    const baseline=await verify("Raw");
    await run().begin();await run().cancel();assert.deepEqual(await rawMonth(store,month),original);
    await run().begin();await run().export(backup);
    const file=JSON.parse(await readFile(backup,"utf8"));file.payload.rows[0].id="changed";await writeFile(bad,JSON.stringify(file));
    await assert.rejects(run().compact(bad),/Corrupt/);
    await assert.rejects(operations("different-user",month).compact(backup),/identity/);
    await assert.rejects(ordinary.commit([ordinary.remove(await ordinary.get("expenses","purchase"))]),/PERMISSION_DENIED/);
    assert.equal(await run().compact(backup,1),"interrupted");
    assert.equal((await rawMonth(store,month)).length,5);
    assert.deepEqual(await verify("Interrupted cleanup"),baseline);
    assert.equal(await run().compact(backup),"compacted");assert.equal((await rawMonth(store,month)).length,0);
    assert.deepEqual(await verify("Compacted"),baseline);
    await assert.rejects(ordinary.commit([ordinary.write("expenses","late",expense)]),/PERMISSION_DENIED/);
    await store.commit([store.write("expenses","purchase",{...expense,amount:fields({amount:999}).amount})]);
    await assert.rejects(run().restore(backup),/conflict/i);
    assert.equal((await rawMonth(store,month)).length,1);
    await store.commit([store.remove(await store.get("expenses","purchase"))]);
    assert.equal(await run().restore(backup,1),"interrupted");
    assert.deepEqual(await verify("Interrupted restore"),baseline);
    assert.equal(await run().restore(backup),"restored");
    assert.deepEqual(await rawMonth(store,month),original);
    assert.equal(await store.get("monthlySummaries",month),null);
    assert.deepEqual(await verify("Restored"),baseline);
    await run().begin();await run().compact(backup);
    const [{initializeApp,deleteApp},{getFirestore,connectFirestoreEmulator,terminate},{commitRepayment}]=await Promise.all([import("firebase/app"),import("firebase/firestore"),import("../../services/repayment-transaction.ts")]);
    const app=initializeApp({projectId:"demo-budgettracker",apiKey:"demo",appId:"demo"}),db=getFirestore(app);
    connectFirestoreEmulator(db,"127.0.0.1",8180,{mockUserToken:{sub:uid}});
    try {
        await commitRepayment(db,uid,{iouId:"open",key:"after-cutover",date:"2024-03-05",amount:100,destination:"bankAccounts",destinationId:"bank"});
        const receipt=unpack((await store.get("repayments","after-cutover")).fields);
        assert.equal(receipt.category.id,"food");assert.equal(receipt.originalMethod.id,"card");assert.equal(receipt.monthKey,"2024-03");
        await run().restore(backup);
        assert.deepEqual(unpack((await store.get("repayments","after-cutover")).fields),receipt);
    } finally {await terminate(db);await deleteApp(app);}
    const empty=operations(uid,"2024-01"),emptyFile=join(temp,"empty.json");
    await empty.begin();await empty.export(emptyFile);await empty.compact(emptyFile);await empty.restore(emptyFile);
    console.log("Passed: exact typed rows/IDs, retained documents, empty month, cancellation, tamper/identity/conflict rejection, and restart.");
} finally {await rm(temp,{recursive:true,force:true});}
