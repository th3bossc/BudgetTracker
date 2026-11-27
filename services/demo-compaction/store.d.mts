export function loopbackStore(uid:string,getToken:()=>Promise<string>):{uid:string};
export function authenticatedStore(uid:string,getToken:()=>Promise<string>,projectId:string,emulator?:boolean):{uid:string;projectId:string};
