import {invalidateClosing} from "./account-checkpoints";
import type { IouCreateInput, IouUpdateInput } from "@/types/create";
import type { IouDB } from "@/types/firebase";
import type { Iou } from "@/types/schema";
import { getMonthKey } from "@/utils/date";
import { commitRepayment,type RepaymentInput } from "./repayment-transaction";
import {
    addDoc,
    collection,
    runTransaction,
    doc,
    FirestoreDataConverter,
    onSnapshot,
    orderBy,
    QueryDocumentSnapshot,
    serverTimestamp,
    SnapshotOptions,
    Timestamp,

    getDocs,
    query,

} from "firebase/firestore";
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";

const TABLE_NAME = "ious";

const iouConverter: FirestoreDataConverter<Iou> = {
    toFirestore(iou: Iou): IouDB {
        return {
            expense: iou.expense,
            paymentMethod: iou.paymentMethod,
            initialAmount: iou.initialAmount,
            amountLeft: iou.amountLeft,
            expenseMonthKey: iou.expenseMonthKey,
            createdMonthKey: iou.createdMonthKey,
            isPaid: iou.isPaid,
            paidAt: iou.paidAt ? Timestamp.fromDate(iou.paidAt) : null,
            createdAt: serverTimestamp(),
        };
    },

    fromFirestore(
        snapshot: QueryDocumentSnapshot,
        options: SnapshotOptions
    ): Iou {
        const data = snapshot.data(options) as IouDB;
        const createdAt = (data.createdAt as Timestamp)?.toDate?.() ?? new Date();
        const fallbackMonthKey = data.monthKey ?? getMonthKey(createdAt);

        return {
            id: snapshot.id,
            legacyRecoveredPaise: data.legacyRecoveredPaise,
            expense: data.expense,
            paymentMethod: data.paymentMethod,
            initialAmount: data.initialAmount ?? data.amountLeft,
            amountLeft: data.amountLeft,
            expenseMonthKey: data.expenseMonthKey ?? fallbackMonthKey,
            createdMonthKey: data.createdMonthKey ?? fallbackMonthKey,
            isPaid: data.isPaid ?? false,
            paidAt: data.paidAt?.toDate?.(),
            createdAt,
        };
    },
};

export const recordRepayment=async(input:RepaymentInput)=>{await invalidateClosing(getCurrentUserId());return commitRepayment(db,getCurrentUserId(),input);};
export const repaymentKey=()=>doc(collection(db,"users",getCurrentUserId(),"repayments")).id;
export const getIous = async (): Promise<Iou[]> => {
    const uid = getCurrentUserId();

    const snapshot = await getDocs(
        collection(db, "users", uid, TABLE_NAME).withConverter(iouConverter)
    );

    return snapshot.docs.map(doc => doc.data());
};

export const addIou = async (input: IouCreateInput) => {
    await invalidateClosing(getCurrentUserId(),new Date());
    const uid = getCurrentUserId();
    const nowMonthKey = getMonthKey(new Date());
    const normalizedInput = {
        ...input,
        expenseMonthKey: input.expenseMonthKey,
        createdMonthKey: input.createdMonthKey ?? nowMonthKey,
    };

    await addDoc(
        collection(db, "users", uid, TABLE_NAME).withConverter(iouConverter),
        {
            ...normalizedInput,
            id: "",
            paidAt: normalizedInput.paidAt,
            createdAt: new Date(),
        }
    );
};

export const updateIou = async (
    iouId: string,
    updates: IouUpdateInput,
) => {
    await invalidateClosing(getCurrentUserId(),undefined,{family:TABLE_NAME,id:iouId});
    const uid = getCurrentUserId();

    const payload: any = { ...updates };

    if (updates.paidAt) {
        payload.paidAt = Timestamp.fromDate(updates.paidAt);
    }

    if (typeof updates.amountLeft === "number") {
        const isPaid = updates.amountLeft <= 0;
        payload.isPaid = isPaid;
        payload.paidAt = isPaid
            ? serverTimestamp()
            : null;
    }

    const ref=doc(db,"users",uid,TABLE_NAME,iouId);
    await runTransaction(db,async transaction=>{
        const row=await transaction.get(ref);
        if(row.get("legacyRecoveredPaise")!==undefined)throw new Error("Use the dated repayment flow.");
        transaction.update(ref,payload);
    });
};

export const deleteIou = async (iouId: string) => {
    await invalidateClosing(getCurrentUserId(),undefined,{family:TABLE_NAME,id:iouId});
    const ref=doc(db,"users",getCurrentUserId(),TABLE_NAME,iouId);
    await runTransaction(db,async transaction=>{
        const row=await transaction.get(ref);
        if(row.get("legacyRecoveredPaise")!==undefined) throw new Error("An IOU with dated repayments cannot be deleted.");
        transaction.delete(ref);
    });
};

export const subscribeToReportingIous=(callback:(rows:Iou[])=>void)=>{
    const uid=getCurrentUserId();
    let legacy:Iou[]|undefined,dated:Iou[]|undefined;
    const emit=()=>{if(legacy && dated)callback([...legacy,...dated]);};
    const stopLegacy=subscribeToIous(rows=>{
        legacy=rows.map(row=>row.legacyRecoveredPaise===undefined?row:{...row,initialAmount:row.amountLeft+row.legacyRecoveredPaise/100});
        emit();
    });
    const stopDated=onSnapshot(collection(db,"users",uid,"repayments"),snapshot=>{
        dated=snapshot.docs.map(row=>{
            const data=row.data();
            return {id:row.id,expense:data.expense,initialAmount:(data.amountPaise ?? Math.round(data.amount*100))/100,amountLeft:0,createdAt:data.date.toDate(),createdMonthKey:data.monthKey,expenseMonthKey:data.monthKey,isPaid:true,
                reportingBankId:data.destination==="bankAccounts"?data.destinationId:undefined,
                reportingMethodId:data.originalMethod.id,paymentMethod:{id:data.destination==="paymentMethods"?data.destinationId:""}};
        });emit();
    });
    return ()=>{stopLegacy();stopDated();};
};
export const subscribeToIous = (
    callback: (ious: Iou[]) => void
) => {
    const uid = getCurrentUserId();

    const q = query(
        collection(db, "users", uid, TABLE_NAME)
            .withConverter(iouConverter),
        orderBy("createdAt", "desc"),
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
        const ious = snapshot.docs.map(doc => doc.data());
        callback(ious);
    });

    return unsubscribe;
};
