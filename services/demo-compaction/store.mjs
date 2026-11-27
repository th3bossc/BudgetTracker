export const project = "demo-budgettracker";
const database = "projects/" + project + "/databases/(default)";
const base = "http://127.0.0.1:8180/v1/";
export const families = ["expenses", "incomes", "investments"];

function segment(value) {
    if (typeof value !== "string" || !value || value.includes("/") || value === "." || value === "..") throw new Error("Invalid document identifier");
    return value;
}

export function fields(object) {
    return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, encode(value)]));
}
function encode(value) {
    if (value === null) return { nullValue: null };
    if (typeof value === "boolean") return { booleanValue: value };
    if (typeof value === "string") return { stringValue: value };
    if (Number.isSafeInteger(value)) return { integerValue: String(value) };
    if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
    if (value && typeof value === "object") return { mapValue: { fields: fields(value) } };
    throw new Error("Unsupported summary or control field");
}
export function unpack(raw) {
    return Object.fromEntries(Object.entries(raw || {}).map(([key, value]) => [key, decode(value)]));
}
function decode(value) {
    if ("mapValue" in value) return unpack(value.mapValue.fields);
    if ("arrayValue" in value) return (value.arrayValue.values || []).map(decode);
    if ("integerValue" in value || "doubleValue" in value) return Number(value.integerValue ?? value.doubleValue);
    return Object.values(value)[0];
}
export function loopbackStore(uid, getToken) {
    segment(uid);
    const root = database + "/documents/users/" + uid;
    async function request(path, options = {}, allowMissing = false) {
        const response = await fetch(base + path, { ...options, redirect: "error", headers: { Authorization: "Bearer " + await getToken(), "Content-Type": "application/json" } });
        if (allowMissing && response.status === 404) return null;
        const body = await response.json();
        if (!response.ok) throw new Error(body.error?.status + ": " + body.error?.message);
        return body;
    }
    const name = (family, id) => root + "/" + segment(family) + "/" + segment(id);
    const url = path => path.split("/").map(encodeURIComponent).join("/");
    return {
        uid, name,
        async get(family, id) { return request(url(name(family,id)), {}, true); },
        async list(family) {
            const documents = [];
            let pageToken = "";
            do {
                const result = await request(url(root + "/" + segment(family)) + "?pageSize=200&pageToken=" + encodeURIComponent(pageToken));
                documents.push(...(result.documents || []));
                pageToken = result.nextPageToken;
            } while (pageToken);
            return documents;
        },
        async commit(writes) { return request(database + "/documents:commit", { method: "POST", body: JSON.stringify({ writes }) }); },
        write(family, id, raw, previous = null) {
            return { update: { name: name(family,id), fields: raw }, currentDocument: previous ? {updateTime: previous.updateTime} : {exists:false} };
        },
        remove(document) { return {delete: document.name, currentDocument:{updateTime:document.updateTime}}; }
    };
}
