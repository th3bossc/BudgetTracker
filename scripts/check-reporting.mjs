import assert from "node:assert/strict";
import { bankMovements,projection } from "../utils/bank-ledger.ts";
const fixtureDate=new Date(2026,10,10);
const movements=bankMovements({incomes:[],transfers:[],investments:[],adjustments:[],expenses:[{id:"purchase",amount:1200,paymentMethod:{id:"card"},date:fixtureDate}],paymentMethods:[{id:"card",isCreditCard:true},{id:"debit",bankAccount:{id:"bank"}}],ious:[{id:"iou",paymentMethod:{id:"debit"},initialAmount:1200,amountLeft:900,createdMonthKey:"2026-11"}],creditCardPayments:[{id:"payment",amount:500,date:fixtureDate,bankAccount:{id:"bank"}}]});
const bill={id:"expenses/schedule_2026-11-15",bank:"bank",day:"2026-11-15",paise:-100000,label:"Bill"};
const forecast=projection(10000,"bank","2026-11-10","2026-12-10",movements,[bill]);
assert.equal(forecast.start,980000);
assert.equal(forecast.closing,880000);
assert.equal(forecast.lowestDay,bill.day);
assert.equal(projection(10000,"bank","2026-11-10","2026-12-10",[...movements,bill],[bill]).closing,880000);
import { nextDue } from "../utils/schedules.ts";
assert.equal(nextDue("2024-01-31","monthly",31),"2024-02-29");
assert.equal(nextDue("2024-02-29","monthly",31),"2024-03-31");
assert.equal(nextDue("2026-12-28","weekly",28),"2027-01-04");
import { defaults, dateKey, occurrences } from "../utils/reminders.ts";
import { monthReport, toPaise } from "../utils/month-report.ts";
const now = new Date(2024,0,31,10);
const prefs=defaults(now);
assert.ok(["ious","cards","deadlines","scheduled"].every(key=>!prefs[key].enabled));
const timing={...prefs.ious, day:31, weekday:5};
const dates=frequency=>occurrences({...timing,frequency},now,65).map(dateKey);
assert.deepEqual(dates("monthly"),["2024-02-29","2024-03-31"]);
assert.deepEqual(dates("fortnightly").slice(0,3),["2024-02-02","2024-02-16","2024-03-01"]);
assert.equal(dates("weekly")[1],"2024-02-09");
assert.equal(dates("daily")[0],"2024-02-01");
assert.deepEqual(occurrences({...timing,time:"25:00"},now),[]);
assert.equal(toPaise(1.23),123);
assert.throws(()=>toPaise(NaN));
assert.deepEqual(monthReport([
    {family:"expenses",paise:123,dimension:"food",method:"card"},{family:"expenses",paise:10,dimension:"food",method:"bank"},
    {family:"incomes",paise:500,dimension:"salary"},{family:"investments",paise:50,dimension:"fund"}
]),{category:{food:133},source:{salary:500},investmentType:{fund:50},paymentMethod:{card:123,bank:10}});
console.log("Passed: cadence, leap February, fortnight anchoring, opt-in defaults, and paise breakdowns.");
