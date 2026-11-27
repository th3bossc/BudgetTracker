import { createHash,randomUUID } from "node:crypto";
import { readFile,writeFile } from "node:fs/promises";
import { emulatorStore } from "./emulator-store.mjs";
import { createEngine } from "../../services/demo-compaction/engine.mjs";
export function operations(uid,month){
    const engine=createEngine(emulatorStore(uid),month,{hash:text=>createHash("sha256").update(text).digest("hex"),uuid:randomUUID});
    return {...engine,export:async path=>writeFile(path,await engine.export(),{flag:"wx",mode:0o600}),
        compact:async(path,batches)=>engine.compact(await readFile(path,"utf8"),batches),
        restore:async(path,batches)=>engine.restore(await readFile(path,"utf8"),batches)};
}
