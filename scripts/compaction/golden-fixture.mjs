import {fields} from "./emulator-store.mjs";
export async function seedGoldenMonth(store,month){
const timestamp={timestampValue:"2024-02-28T18:30:00.123456Z"};
const source=(data)=>({...fields({monthKey:month,...data}),date:timestamp,createdAt:timestamp});
const expense=source({amount:1200,category:{id:"food"},paymentMethod:{id:"card"},description:"Fixture"});
expense.exact={mapValue:{fields:{large:{integerValue:"9007199254740993"},bytes:{bytesValue:"AQID"},fraction:{doubleValue:0.25}}}};

    await store.commit([
        store.write("bankAccounts","bank",fields({name:"Bank",openingBalance:10000})),
        store.write("paymentMethods","card",fields({name:"Card",isCreditCard:true,creditLimit:5000})),
        store.write("paymentMethods","debit",fields({name:"Debit",bankAccount:{id:"bank"}})),
        store.write("expenseCategories","food",fields({name:"Archived food",isArchived:true})),
        store.write("investmentTypes","fund",fields({name:"Fund"})),store.write("incomeSources","salary",fields({name:"Salary"})),
        store.write("budgets","food",fields({monthKey:month,amount:1500,category:{id:"food"}})),
        store.write("paymentChannelBudgets","card",fields({monthKey:month,amount:2000,paymentMethod:{id:"card"}})),
        store.write("expenses","purchase",expense),
        store.write("incomes","pay",source({amount:500,source:{id:"salary"},bankAccount:{id:"bank"}})),
        store.write("investments","invest",source({amount:500,type:{id:"fund"},paymentMethod:{id:"debit"}})),
        store.write("ious","open",fields({expense:{id:"purchase"},expenseMonthKey:month,amountLeft:900,initialAmount:1200,legacyRecoveredPaise:0,createdMonthKey:month,paymentMethod:{id:"card"}})),
        store.write("repayments","partial",source({amountPaise:30000,expense:{id:"purchase"},destination:"bankAccounts",destinationId:"bank",category:{id:"food"},originalMethod:{id:"card"},amount:300})),
        store.write("repayments","next-month",{...source({monthKey:"2024-03",amountPaise:10000,expense:{id:"purchase"},destination:"bankAccounts",destinationId:"bank",category:{id:"food"},originalMethod:{id:"card"}}),date:{timestampValue:"2024-03-02T00:00:00Z"}}),
        store.write("creditCardPayments","payment",source({amount:500,bankAccount:{id:"bank"},paymentMethod:{id:"card"}})),
        store.write("statements","final",fields({entered:120000,charges:120000})),store.write("reconciliations","final",fields({tracked:980000}))
    ]);
    const zero=source({amount:0,category:{id:"food"},paymentMethod:{id:"card"}});
    await store.commit(Array.from({length:52},(_,index)=>store.write("expenses","zero-"+index,zero)));

}
