import {fields,unpack,families} from "./store.mjs";
import {rawMonth,summarize} from "./report.mjs";
function canonical(value) {
    if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
    if(value && typeof value==="object")return "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonical(value[key])).join(",")+"}";
    return JSON.stringify(value);
}
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const equal=(first,second)=>canonical(first)===canonical(second);
function batchRows(rows,cursor) {
    let end=cursor,bytes=0;
    while(end<rows.length && end<cursor+50){
        const size=new TextEncoder().encode(JSON.stringify(rows[end])).length+2048;
        if(bytes+size>4000000)break;
        bytes+=size;end++;
    }
    assert(end>cursor || end===rows.length,"A source row exceeds the restore batch limit.");
    return rows.slice(cursor,end);
}
export function createEngine(store,month,{hash,uuid}) {
    const uid=store.uid,project=store.projectId;
    const digest=value=>hash(canonical(value));
    assert(/^\d{4}-(0[1-9]|1[0-2])$/.test(month),"Invalid month");
    const now=new Date(Date.now()+19800000);
    assert(month<new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-5,1)).toISOString().slice(0,7),"Month is in the retention window");

    const lock=()=>store.get("maintenance","active");
    const stateWrite=(state,previous)=>store.write("maintenance","active",fields(state),previous);
    async function owned(phases) {
        const previous=await lock();
        assert(previous,"No active operation");
        const state=unpack(previous.fields);
        assert(state.month===month && phases.includes(state.phase),"Conflicting operation or phase");
        return {previous,state};
    }
    async function load(path) {
        const file=JSON.parse(path);
        const payload=file.payload;
        assert(payload?.uid===uid && payload.month===month && payload.project===project && payload.version===1 && payload.currency==="INR","Wrong backup identity or schema");
        assert(file.checksum===await digest(payload),"Corrupt backup");
        const ids=new Set();
        for(const row of payload.rows){
            assert(families.includes(row.collection),"Unsupported source collection");
            const key=store.name(row.collection,row.id);
            assert(!ids.has(key),"Duplicate backup row"); ids.add(key);
        }
        return file;
    }
    async function advance(file,phase,maxBatches) {
        let batches=0;
        while(batches<maxBatches){
            const {previous,state}=await owned([phase]);
            assert(state.checksum===file.checksum,"Wrong backup for operation");
            const rows=batchRows(file.payload.rows,state.cursor);
            if(!rows.length){
                const live=await rawMonth(store,month);
                const summary=await store.get("monthlySummaries",month);
                assert(summary && unpack(summary.fields).checksum===file.checksum,"Summary manifest mismatch");
                assert(phase==="deleting"?live.length===0:equal(live,file.payload.rows),"Final verification failed");
                if(phase==="restoring"){
                    const rebuilt=await summarize(store,month,live),frozen=unpack(summary.fields).report;
                    for(const key of ["totals","breakdown","bankDelta","bankFlow","cardDelta"])assert(equal(rebuilt[key],frozen[key]),"Final restored totals differ: "+key);
                }
                const writes=[store.remove(previous)];
                if(phase==="restoring")writes.push(store.remove(summary));
                await store.commit(writes);
                return phase==="deleting"?"compacted":"restored";
            }
            const writes=await Promise.all(rows.map(async row=>{
                const current=await store.get(row.collection,row.id);
                if(phase==="deleting"){
                    assert(current && equal(current.fields,row.fields),"Source changed during deletion");
                    return store.remove(current);
                }
                if(current){assert(equal(current.fields,row.fields),"Restore conflict");return null;}
                return store.write(row.collection,row.id,row.fields);
            }));
            await store.commit([...writes.filter(Boolean),stateWrite({...state,cursor:state.cursor+rows.length,batch:rows.map(row=>row.collection+"/"+row.id)},previous)]);
            batches++;
        }
        return "interrupted";
    }
    return {
        async status(){
            const active=await lock();
            const state=active && unpack(active.fields);
            if(state && state.month!==month)return {phase:"other",month:state.month,cursor:state.cursor};
            const summary=await store.get("monthlySummaries",month);
            return {phase:state?.phase??(summary?"compacted":"raw"),month,cursor:state?.cursor??0};
        },
        async preview(){
            const summary=await store.get("monthlySummaries",month);
            return summary?unpack(summary.fields).report:summarize(store,month,await rawMonth(store,month));
        },
        async begin(){
            assert(!await store.get("monthlySummaries",month),"Already compacted");
            await store.commit([stateWrite({month,operation:uuid(),phase:"backup",cursor:0},null)]);
        },
        async cancel(){const {previous,state}=await owned(["backup","restoring"]);assert(!state.cursor,"Restore has started; resume from backup");await store.commit([store.remove(previous)]);},
        async export(){
            const {previous}=await owned(["backup"]);
            const rows=await rawMonth(store,month),report=await summarize(store,month,rows);
            const payload={version:1,currency:"INR",project,uid,month,totals:report.totals,breakdown:report.breakdown,rows};
            assert((await lock())?.updateTime===previous.updateTime,"Backup lock changed");
            return JSON.stringify({payload,checksum:await digest(payload)});
        },
        async compact(path,maxBatches=Infinity){
            const file=await load(path);
            const {previous,state}=await owned(["backup","deleting"]);
            if(state.phase==="backup"){
                const rows=await rawMonth(store,month);
                assert(equal(rows,file.payload.rows),"File does not match locked source");
                const report=await summarize(store,month,rows);
                assert(equal(report.totals,file.payload.totals) && equal(report.breakdown,file.payload.breakdown),"Backup totals mismatch");
                const chunks={};
                for(let cursor=0;cursor<rows.length;){
                    const batch=batchRows(rows,cursor);
                    chunks[cursor]=(await hash(batch.map(row=>row.collection+"/"+row.id).join("/"))).toUpperCase();
                    cursor+=batch.length;
                }
                const summary=fields({checksum:file.checksum,count:rows.length,chunks,report});
                assert(new TextEncoder().encode(JSON.stringify(summary)).length<900000,"Summary exceeds conservative size limit");
                await store.commit([store.write("monthlySummaries",month,summary),stateWrite({...state,phase:"deleting",total:rows.length,batch:[],checksum:file.checksum},previous)]);
            }
            return advance(file,"deleting",maxBatches);
        },
        async restore(path,maxBatches=Infinity){
            const file=await load(path),summary=await store.get("monthlySummaries",month);
            assert(summary && unpack(summary.fields).checksum===file.checksum,"Wrong backup for summary");
            if(!await lock())await store.commit([stateWrite({month,operation:uuid(),phase:"restoring",checksum:file.checksum,total:file.payload.rows.length,batch:[],cursor:0},null)]);
            const {state}=await owned(["restoring"]);
            assert(state.checksum===file.checksum,"Restore manifest mismatch");
            const frozen=unpack(summary.fields).report;
            const rebuilt=await summarize(store,month,file.payload.rows);
            for(const key of ["totals","breakdown","bankDelta","cardDelta"])assert(equal(frozen[key],rebuilt[key]),"Restored reporting would differ: "+key);
            const wanted=new Map(file.payload.rows.map(row=>[store.name(row.collection,row.id),row.fields]));
            for(const row of await rawMonth(store,month))assert(equal(wanted.get(store.name(row.collection,row.id)),row.fields),"Conflicting or unexpected raw row");
            for(const row of file.payload.rows){const current=await store.get(row.collection,row.id);assert(!current || equal(current.fields,row.fields),"Conflicting restore ID");}
            return advance(file,"restoring",maxBatches);
        }
    };
}
