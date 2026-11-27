import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { collection, doc, getDocs, limit, onSnapshot, query, setDoc, where } from "firebase/firestore";
import { db, auth } from "./firebase";
import { defaults, occurrences, dateKey, type Preferences } from "@/utils/reminders";
import { localDate, nextDue } from "@/utils/schedules";

const managedBy = "budget-tracker-managed";
export const notificationsSupported = Platform.OS !== "web" && Constants.appOwnership !== "expo";
const prefDoc = (uid: string) => doc(db,"users",uid,"preferences","reminders");
export const watchPreferences = (uid: string, next: (prefs: Preferences) => void, fail: (error: Error) => void) => onSnapshot(prefDoc(uid), snap => next({...defaults(), ...snap.data()} as Preferences), fail);
export const savePreferences = (uid: string, prefs: Preferences) => setDoc(prefDoc(uid), prefs);
export const requestNotificationPermissions = async () => notificationsSupported && (await Notifications.requestPermissionsAsync()).granted;
export async function initializeNotifications() {
    if (!notificationsSupported) return;
    Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
    if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", {name: "Reminders", importance: Notifications.AndroidImportance.DEFAULT});
}
type Alert = { date: Date; title: string; body: string; route: string };
let queue: Promise<void> = Promise.resolve();
export function reconcile(uid?: string, prefs?: Preferences) {
    if (!notificationsSupported) return Promise.resolve();
    const work = async () => {
        if (uid !== auth.currentUser?.uid) return;
        const now = new Date();
        const desired = new Map<string, Alert>();
        const add = (family: string, date: Date, title: string, body: string, route: string) => desired.set([uid,family,date.getTime()].join(":"), {date,title,body,route});
        if (uid && prefs && !prefs.paused && (prefs.ious.enabled || prefs.cards.enabled || prefs.deadlines.enabled || prefs.scheduled.enabled) && (await Notifications.getPermissionsAsync()).granted) {
            if (prefs.scheduled.enabled) {
                const horizon=new Date(now); horizon.setDate(horizon.getDate()+37);
                const rows=await getDocs(query(collection(db,"users",uid,"schedules"),where("next",">=",dateKey(now)),where("next","<=",dateKey(horizon))));
                const [hours,minutes]=prefs.scheduled.time.split(":").map(Number);
                for(const row of rows.docs){
                    const item=row.data();
                    if(!["weekly","monthly"].includes(item.cadence) || !Number.isInteger(item.anchorDay) || item.anchorDay<1 || item.anchorDay>31)continue;
                    for(let due=item.next;due<=dateKey(horizon);due=nextDue(due,item.cadence,item.anchorDay)){
                        for(const lead of prefs.scheduled.leads){const date=localDate(due);date.setHours(hours,minutes,0,0);date.setDate(date.getDate()-lead);
                            if(date>now)add("scheduled:"+row.id+":"+due,date,"Scheduled entry",item.title+" · "+due,"/plan");
                        }
                    }
                }
            }
            if (prefs.ious.enabled) {
                const open = await getDocs(query(collection(db,"users",uid,"ious"), where("amountLeft",">",0),limit(1)));
                if (!open.empty) for (const date of occurrences(prefs.ious,now)) add("ious",date,"Outstanding IOUs","Review your outstanding repayments.","/ious");
            }
            if (prefs.cards.enabled || prefs.deadlines.enabled) {
                const snapshot = await getDocs(query(collection(db,"users",uid,"paymentMethods"),where("isCreditCard","==",true)));
                const cards = snapshot.docs.filter(card => !card.data().isArchived);
                if (cards.length && prefs.cards.enabled) for (const date of occurrences(prefs.cards,now)) add("cards",date,"Card check-in","Review your credit card activity.","/accounts");
                const covered=new Set<string>();
                if(prefs.deadlines.enabled){
                    const first=new Date(now.getFullYear(),now.getMonth(),1),last=new Date(now.getFullYear(),now.getMonth()+4,1);
                    const statements=await getDocs(query(collection(db,"users",uid,"statements"),where("due",">=",dateKey(first)),where("due","<",dateKey(last))));
                    for(const statement of statements.docs){
                        const item=statement.data(),card=cards.find(row=>row.id===item.cardId);if(!card)continue;
                        covered.add(card.id+":"+item.due.slice(0,7));
                        const linked=await getDocs(query(collection(db,"users",uid,"creditCardPayments"),where("statementId","==",statement.id)));
                        const paid=linked.docs.reduce((sum,row)=>row.get("paymentMethod.id")===card.id && dateKey(row.get("date").toDate())<=dateKey(now)?sum+Math.round(row.get("amount")*100):sum,0);
                        if(paid>=item.entered)continue;
                        const [hour,minute]=prefs.deadlines.time.split(":").map(Number);
                        for(const lead of prefs.deadlines.leads){const date=localDate(item.due);date.setHours(hour,minute,0,0);date.setDate(date.getDate()-lead);
                            if(date>now)add("statement:"+statement.id,date,card.get("name")+" · statement due","Payment due "+item.due,"/accounts?card="+encodeURIComponent(card.id));}
                    }
                }
                if (prefs.deadlines.enabled) for (const card of cards) {
                    const due = card.data().billingDueDay;
                    if (!due) continue;
                    const [hour, minute] = prefs.deadlines.time.split(":").map(Number);
                    for (let offset = 0; offset <= 3; offset++) {
                        const last = new Date(now.getFullYear(),now.getMonth()+offset+1,0);
                        const deadline = new Date(last.getFullYear(),last.getMonth(),Math.min(due,last.getDate()),hour,minute);
                        if(covered.has(card.id+":"+dateKey(deadline).slice(0,7)))continue;
                        for (const lead of prefs.deadlines.leads) {
                            const date = new Date(deadline); date.setDate(date.getDate()-lead);
                            if (date > now) add(card.id+":"+dateKey(deadline), date, card.data().name + " · billing reminder", "Configured due date: "+dateKey(deadline), "/payment-method/"+card.id);
                        }
                    }
                }
            }
        }
        if (uid !== auth.currentUser?.uid) return;
        const remaining = new Map([...desired].sort((first,second)=>first[1].date.getTime()-second[1].date.getTime()).slice(0,60));
        for (const item of await Notifications.getAllScheduledNotificationsAsync()) {
            const data = item.content.data;
            if (data?.managedBy !== managedBy) continue;
            const key = String(data.key);
            const expected = remaining.get(key);
            if (expected && expected.title === item.content.title && expected.body === item.content.body) remaining.delete(key);
            else await Notifications.cancelScheduledNotificationAsync(item.identifier);
        }
        for (const [key, alert] of remaining) {
            if (uid !== auth.currentUser?.uid) return;
            await Notifications.scheduleNotificationAsync({identifier:key, content:{title:alert.title,body:alert.body,data:{managedBy,uid,key,route:alert.route}},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:alert.date}});
        }
    };
    queue = queue.catch(() => {}).then(work);
    return queue;
}
export function watchReminderInputs(uid:string,prefs:Preferences,refresh:()=>void,fail:(error:Error)=>void){
    if(prefs.paused)return ()=>{};
    const queries=[];
    if(prefs.ious.enabled)queries.push(query(collection(db,"users",uid,"ious"),where("amountLeft",">",0),limit(1)));
    if(prefs.deadlines.enabled){queries.push(query(collection(db,"users",uid,"statements"),where("due",">=",dateKey(new Date()))));queries.push(query(collection(db,"users",uid,"creditCardPayments"),where("statementId",">","")));}
    if(prefs.cards.enabled || prefs.deadlines.enabled)queries.push(query(collection(db,"users",uid,"paymentMethods"),where("isCreditCard","==",true)));
    if(prefs.scheduled.enabled){const end=new Date();end.setDate(end.getDate()+37);queries.push(query(collection(db,"users",uid,"schedules"),where("next",">=",dateKey(new Date())),where("next","<=",dateKey(end))));}
    const stops=queries.map(source=>{let first=true;return onSnapshot(source,()=>{if(!first)refresh();first=false;},fail);});
    return ()=>stops.forEach(stop=>stop());
}
export function notificationRoute(response: Notifications.NotificationResponse) {
    const data = response.notification.request.content.data;
    if (data?.managedBy !== managedBy || !auth.currentUser || data.uid !== auth.currentUser.uid || typeof data.route !== "string") return;
    if (["/ious","/accounts","/plan"].includes(data.route) || /^\/accounts\?card=[\w-]+$/.test(data.route) || /^\/payment-method\/[\w-]+$/.test(data.route)) return data.route;
}
