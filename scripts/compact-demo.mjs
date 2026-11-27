import { operations } from "./compaction/operations.mjs";
const [command,uid,month,file]=process.argv.slice(2);
if(!["begin","export","cancel","compact","restore"].includes(command) || !uid || !month || (["export","compact","restore"].includes(command)&&!file))throw new Error("Usage: compact-demo.mjs begin|export|cancel|compact|restore UID YYYY-MM [file]");
const result=await operations(uid,month)[command](file);
console.log(result??"Done");
