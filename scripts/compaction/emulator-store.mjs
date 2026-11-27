import { createMockUserToken } from "@firebase/util";
import { loopbackStore,project } from "../../services/demo-compaction/store.mjs";
export {project,fields,unpack,families} from "../../services/demo-compaction/store.mjs";
export function emulatorStore(uid, maintenance = true) {
    if(process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180")throw new Error("Requires loopback Firestore emulator");
    return loopbackStore(uid,()=>createMockUserToken({sub:uid,compactionWorker:maintenance},project));
}
