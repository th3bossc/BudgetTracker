import {loopbackStore} from "../../services/demo-compaction/store.mjs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {chromium} from "playwright-core";
import {seedGoldenMonth} from "./golden-fixture.mjs";
import {emulatorStore,unpack} from "./emulator-store.mjs";
import {rawMonth,readMonth} from "./month-report.mjs";

const month="2024-02",email="fixture-"+randomUUID()+"@example.invalid",password=randomUUID();
async function authRequest(path,body,admin=false){
    const response=await fetch("http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/"+path+"?key=demo-key",{method:"POST",redirect:"error",headers:{"Content-Type":"application/json",...(admin?{Authorization:"Bearer owner"}:{})},body:JSON.stringify(body)});
    assert.ok(response.ok,await response.clone().text());return response.json();
}
const {localId:uid}=await authRequest("accounts:signUp",{email,password,returnSecureToken:true});
if(process.env.RELEASE_RULES!=="1")await authRequest("projects/demo-budgettracker/accounts:update",{localId:uid,customAttributes:JSON.stringify({compactionWorker:true})},true);
const store=emulatorStore(uid);
await seedGoldenMonth(process.env.RELEASE_RULES==="1"?loopbackStore(uid,async()=>"owner"):store,month);
const original=await rawMonth(store,month);
const expected=await readMonth(store,month);
async function verify(label){
    const report=await readMonth(store,month);
    assert.deepEqual(report,expected);
    const account=unpack((await store.get("bankAccounts","bank")).fields);
    const payments=(await store.list("creditCardPayments")).map(item=>unpack(item.fields)).filter(row=>row.monthKey===month);
    const recovered=(await store.list("repayments")).map(item=>unpack(item.fields)).filter(row=>row.monthKey===month);
    const bank=account.openingBalance*100+report.bankDelta.bank+recovered.filter(row=>row.destinationId==="bank").reduce((sum,row)=>sum+row.amountPaise,0)-payments.reduce((sum,row)=>sum+row.amount*100,0);
    const liability=report.cardDelta.card-payments.reduce((sum,row)=>sum+row.amount*100,0);
    const net=report.totals.expenses.paise-recovered.reduce((sum,row)=>sum+row.amountPaise,0);
    assert.deepEqual([bank,liability,net],[980000,70000,90000]);
    console.log(label+": ₹9,800 bank / ₹700 card / ₹900 net spending");
}
const temp=await mkdtemp(join(tmpdir(),"budgettracker-ui-")),file=join(temp,"selected-backup.json");
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
    const context=await browser.newContext({timezoneId:"Asia/Kolkata"}),page=await context.newPage();
    await context.route("**/*",route=>{
        const url=new URL(route.request().url());
        if(["localhost","127.0.0.1"].includes(url.hostname)||["blob:","data:"].includes(url.protocol))return route.continue();
        return route.abort();
    });
    page.setDefaultTimeout(20000);
    page.on("requestfailed",request=>console.log("Request failed:",new URL(request.url()).origin,request.failure()?.errorText));
    const appErrors=[];
    page.on("pageerror",error=>appErrors.push(error.message));
    const click=name=>page.getByRole("button",{name,exact:true}).click();
    const text=async value=>page.getByText(value,{exact:true}).waitFor();
    async function choose(){
        const picker=page.waitForEvent("filechooser");await click("Select saved backup");await (await picker).setFiles(file);
    }
    // February is eligible for compaction when viewed from September.
    let reports;
    async function verifyScreens(stage) {
        async function see(regex) {
            await reports.getByText(regex).first().waitFor({timeout:10000}).catch(async error => {
                throw new Error(stage + " missing " + regex + " on " + reports.url() + "\n" + (await reports.locator("body").innerText()).slice(0,1500), {cause:error});
            });
        }
        await reports.clock.setFixedTime(new Date("2024-09-30T18:00:00+05:30"));
        await reports.goto("http://localhost:8195/home");
        for(let i=0;i<7;i++) await reports.getByRole("button",{name:"Previous month"}).click();
        await see(/^February 2024$/);
        await see(/^₹\s*900\.00$/);
        await see(/Gross spend.*1,200\.00.*recoveries.*300\.00/);
        await see(/Income.*500\.00.*Investments.*500\.00/);
        await reports.clock.setFixedTime(new Date("2024-02-29T18:00:00+05:30"));
        await reports.goto("http://localhost:8195/plan");
        await reports.getByRole("button",{name:"Budgets",exact:true}).click();

        await see(/900\.00.*spent.*1,500\.00.*limit/);
        await see(/600\.00.*remaining/);
        await reports.clock.setFixedTime(new Date("2024-09-30T18:00:00+05:30"));
        await reports.goto("http://localhost:8195/accounts");
        await see(/^₹\s*9,900\.00$/);
        await see(/700\.00 outstanding/);
        console.log(stage + " rendered Home, Budgets and Accounts match: ₹900 net, ₹1,200 gross, ₹300 recovered, ₹500 income and invested, ₹900 of ₹1,500 used, ₹9,900 current bank (includes March repayment), ₹700 card.");
    }
    await verify("Raw");
    await page.goto("http://localhost:8195/login",{timeout:120000});
    await page.locator("input").first().fill(email);await page.locator("input[type=password]").fill(password);
    await click("Login");
    try {await click("Open settings");} catch(error){console.error("Login result:",page.url(),(await page.locator("body").innerText()).slice(-1000));throw error;}
    const reportContext=await browser.newContext({timezoneId:"Asia/Kolkata",storageState:await context.storageState({indexedDB:true})});
    await reportContext.route("**/*",route=>["localhost","127.0.0.1"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
    reports=await reportContext.newPage();reports.on("pageerror",e=>{appErrors.push(e.message);console.error(e.message);});
    await reports.clock.setFixedTime(new Date("2024-09-30T18:00:00+05:30"));
    await verifyScreens("Raw");
    const monitors=[];
    for(const screen of ["home","plan","accounts"]){
        const live=await reportContext.newPage();
        await live.clock.setFixedTime(new Date(screen==="plan"?"2024-02-29T18:00:00+05:30":"2024-09-30T18:00:00+05:30"));
        await live.goto("http://localhost:8195/"+screen);
        if(screen==="plan")await live.getByRole("button",{name:"Budgets",exact:true}).click();
        if(screen==="home")for(let i=0;i<7;i++)await live.getByRole("button",{name:"Previous month",exact:true}).click();
        const pattern=screen==="plan"?/900.00.*spent.*1,500.00/:screen==="home"?/Gross spend.*1,200.00/:/700.00 outstanding/;
        await live.getByText(pattern).first().waitFor();
        const client=await reportContext.newCDPSession(live);
        await client.send("Network.enable");await client.send("Network.emulateNetworkConditions",{offline:false,latency:250,downloadThroughput:256000,uploadThroughput:128000});
        await live.evaluate(screen=>{
            window.mismatches=[];window.matched=0;
            const check=()=>{
                const body=document.body.innerText,normalized=body.replaceAll(/\s+/g," ");
                const values=screen==="home"?normalized.match(/Gross spend ₹ ([0-9,.]+)/):screen==="plan"?normalized.match(/₹ ([0-9,.]+) spent/):normalized.match(/Bank accounts.*?₹\s*([0-9,.]+)/);
                const wanted=screen==="home"?"1,200.00":screen==="plan"?"900.00":"9,900.00";
                if(values)window.matched++;
                if(values&&values[1]!==wanted)window.mismatches.push(values[1]);
            };
            new MutationObserver(check).observe(document.body,{childList:true,subtree:true,characterData:true});check();
        },screen);
        monitors.push([screen,live]);
    }
    await page.getByText("Data & storage",{exact:true}).click();
    await page.getByLabel("Ledger month",{exact:true}).fill(month);
    await click("Lock month for backup").catch(async error=>{throw new Error((await page.locator("body").innerText()).slice(-1200),{cause:error});});
    const download=page.waitForEvent("download");await click("Save local backup");await (await download).saveAs(file);
    await choose();await click("Verify and compact");await text("State: deleting · checkpoint 50");
    assert.equal((await rawMonth(store,month)).length,5);await verifyScreens("Interrupted deletion");
    await page.reload();await text("State: deleting · checkpoint 50");
    assert.equal(await page.getByRole("button",{name:"Resume compaction",exact:true}).count(),0);
    await choose();await click("Resume compaction");await text("State: deleting · checkpoint 55");
    await click("Resume compaction");await text("State: compacted");
    assert.equal((await rawMonth(store,month)).length,0);await verify("Compacted"); await verifyScreens("Compacted");
    await choose();await click("Verify and restore");await text("State: restoring · checkpoint 50");
    assert.equal((await rawMonth(store,month)).length,50);await verifyScreens("Interrupted restore");
    await page.reload();await text("State: restoring · checkpoint 50");
    await choose();await click("Resume restore");await text("State: restoring · checkpoint 55");
    await click("Resume restore");await text("Restore verified. Original rows are authoritative.");
    assert.deepEqual(await rawMonth(store,month),original);await verify("Restored"); await verifyScreens("Restored");
    for(const [screen,live] of monitors){
        assert.ok(await live.evaluate(()=>window.matched>0),screen+" did not observe financial values");
        assert.deepEqual(await live.evaluate(()=>window.mismatches),[],screen+" presented an inconsistent amount during cutover");
    }
    console.log("Continuous Home, Plan and Accounts observers saw no intermediate amount mismatch under delayed network.");
    assert.deepEqual(appErrors,[]);
    console.log("Passed Settings download/reselection, reload during cleanup and restore, and exact 55-row restoration.");
}finally{await browser.close();await rm(temp,{recursive:true,force:true});}

