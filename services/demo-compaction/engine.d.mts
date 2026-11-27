export type Status={phase:"raw"|"backup"|"deleting"|"compacted"|"restoring"|"other";month:string;cursor:number};
export type Report={totals:Record<string,{count:number;paise:number}>;linkedExpenses:Record<string,unknown>;recoveryAtCutover:{category:Record<string,number>}};
export function createEngine(store:{uid:string},month:string,crypto:{hash:(text:string)=>Promise<string>;uuid:()=>string}):{
    status():Promise<Status>;preview():Promise<Report>;begin():Promise<void>;cancel():Promise<void>;export():Promise<string>;
    compact(file:string,batches:number):Promise<string>;restore(file:string,batches:number):Promise<string>
};
