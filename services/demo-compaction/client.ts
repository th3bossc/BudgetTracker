import { digestStringAsync, CryptoDigestAlgorithm, randomUUID } from "expo-crypto";
import { auth, demoCompactionEnabled } from "../firebase";
import { authenticatedStore } from "./store.mjs";
import { createEngine } from "./engine.mjs";

export function maintenanceMonth(uid: string, month: string) {
    const projectId = auth.app.options.projectId;
    if (!projectId) throw new Error("Missing Firebase project.");
    const store = authenticatedStore(uid, async () => {
        const user = auth.currentUser;
        if (!user || user.uid !== uid) throw new Error("Sign in again to continue.");
        const token = await user.getIdToken();
        if (auth.currentUser !== user) throw new Error("Your account changed.");
        return token;
    }, projectId, demoCompactionEnabled);
    return createEngine(store, month, {hash: text => digestStringAsync(CryptoDigestAlgorithm.SHA256, text), uuid: randomUUID});
}
