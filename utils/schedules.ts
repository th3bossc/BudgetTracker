export type Cadence = "weekly" | "monthly";
export function localDate(key:string) {
    if(!/^\d{4}-\d\d-\d\d$/.test(key)) throw new Error("Enter the date as YYYY-MM-DD.");
    const [year, month, day]=key.split("-").map(Number);
    const date=new Date(year,month-1,day,12);
    if(date.getFullYear()!==year || date.getMonth()!==month-1 || date.getDate()!==day) throw new Error("Invalid calendar date.");
    return date;
}
export function nextDue(key:string,cadence:Cadence,anchorDay:number) {
    const next=localDate(key);
    if(cadence==="weekly") next.setDate(next.getDate()+7);
    else {
        next.setDate(1);next.setMonth(next.getMonth()+1);
        next.setDate(Math.min(anchorDay,new Date(next.getFullYear(),next.getMonth()+1,0).getDate()));
    }
    return [next.getFullYear(),String(next.getMonth()+1).padStart(2,"0"),String(next.getDate()).padStart(2,"0")].join("-");
}
