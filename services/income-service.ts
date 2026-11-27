import {synchronizedListener} from "./ledger-listener";
import {invalidateClosing} from "./account-checkpoints";
import type { IncomeCreateInput, IncomeUpdateInput } from "@/types/create";
import type { IncomeDB } from "@/types/firebase";
import type { Income } from "@/types/schema";
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    FirestoreDataConverter,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    QueryDocumentSnapshot,
    serverTimestamp,
    SnapshotOptions,
    Timestamp,
    updateDoc,
} from 'firebase/firestore';
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";

const incomeConverter: FirestoreDataConverter<Income> = {
    toFirestore(income: Income): IncomeDB {
        return {
            amount: income.amount,
            source: income.source,
            bankAccount: income.bankAccount,
            description: income.description,
            date: Timestamp.fromDate(income.date),
            monthKey: income.monthKey,
            createdAt: serverTimestamp(),
        }
    },
    fromFirestore(
        snapshot: QueryDocumentSnapshot,
        options: SnapshotOptions
    ): Income {
        const data = snapshot.data(options) as IncomeDB;

        return {
            id: snapshot.id,
            amount: data.amount,
            source: data.source,
            bankAccount: data.bankAccount,
            description: data.description,
            date: data.date.toDate(),
            monthKey: data.monthKey,
            createdAt: (data?.createdAt as Timestamp)?.toDate?.() ?? new Date()
        }
    }
}

const TABLE_NAME = "incomes"

export const getIncomes = async (): Promise<Income[]> => {
    const uid = getCurrentUserId();

    const snapshot = await getDocs(
        collection(db, 'users', uid, TABLE_NAME).withConverter(incomeConverter)
    );

    return snapshot.docs.map(doc => doc.data());
}

export const addIncome = async (
    input: IncomeCreateInput
) => {
    await invalidateClosing(getCurrentUserId(),input.date);
    const uid = getCurrentUserId();

    await addDoc(collection(db, 'users', uid, TABLE_NAME).withConverter(incomeConverter), {
        ...input,
        id: '',
        createdAt: new Date()
    })
}

export const updateIncome = async (
    incomeId: string,
    updates: IncomeUpdateInput,
) => {
    await invalidateClosing(getCurrentUserId(),updates.date,{family:TABLE_NAME,id:incomeId});
    const uid = getCurrentUserId();

    const payload: any = { ...updates };

    if (updates.date)
        payload.date = Timestamp.fromDate(updates.date);

    await updateDoc(
        doc(db, 'users', uid, TABLE_NAME, incomeId),
        payload,
    )
}

export const deleteIncome = async (
    incomeId: string,
) => {
    await invalidateClosing(getCurrentUserId(),undefined,{family:TABLE_NAME,id:incomeId});
    const uid = getCurrentUserId();

    await deleteDoc(
        doc(db, 'users', uid, TABLE_NAME, incomeId),
    );
}

export const subscribeToIncomes = (
    callback: (incomes: Income[]) => void
) => {
    const uid = getCurrentUserId();

    const q = query(
        collection(db, 'users', uid, TABLE_NAME)
            .withConverter(incomeConverter),
        orderBy("date", "desc")
    );

    const unsubscribe = synchronizedListener<Income[]>(db,receive=>onSnapshot(q,{includeMetadataChanges:true}, (snapshot) => {
        if(snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites)return;
        const incomes = snapshot.docs.map(doc => doc.data())
        receive(incomes);
    }),callback);
    return unsubscribe;
}
