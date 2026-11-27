export type StatementMovement={key:string;day:string;amount:number};
export function statementCycle(start:string,end:string,movements:StatementMovement[],archived:ReadonlyMap<string,number>){
    let opening=0,credits=0,charges=0;
    const entries:StatementMovement[]=[];
    let partial=false;
    for(const [month,amount] of archived){
        if(month<start.slice(0,7))opening+=amount;
        else if(amount!==0 && month<=end.slice(0,7))partial=true;
    }
    for(const row of movements){
        // Legacy recoveries only identify a month. A complete month has a determinate total.
        let day=row.day;
        if(day.length===7){
            if(day<start.slice(0,7)){opening+=row.amount;continue;}
            if(day>end.slice(0,7))continue;
            const last=new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).getUTCDate();
            if(start>day+"-01" || end<day+"-"+last){partial=true;continue;}
            day+="-01";
        }
        if(day<start)opening+=row.amount;
        else if(day<=end){
            entries.push(row);
            if(row.amount<0)credits-=row.amount;else charges+=row.amount;
        }
    }
    entries.sort((a,b)=>a.key.localeCompare(b.key));
    return {opening,credits,charges,closing:opening+charges-credits,entries,partial};
}
