import { useEffect, useMemo, useState } from "react";
import { useArchivedMonths } from "./use-archived-months";
import { rawOnly, archivedCardCharges } from "@/utils/archived-months";
import { subscribeToExpenses } from "@/services/expense-service";
import { subscribeToInvestments } from "@/services/investment-service";
import { subscribeToPaymentMethods } from "@/services/payment-method-service";
import { subscribeToCreditCardPayments } from "@/services/credit-card-payment-service";
import { subscribeToReportingIous as subscribeToIous } from "@/services/iou-service";
import { CreditCardPayment, Expense, Iou, Investment, PaymentMethod } from "@/types/schema";
import { getIouRecoveredAmount } from "@/utils/iou";

export interface CreditCardComputed extends PaymentMethod {
    amountUsed: number;
    creditBalance: number;
    liabilityBalance: number;
    availableCredit: number | null;
    isOverLimit: boolean;
    monthlyCharges: number;
    monthlyPayments: number;
    monthlyNetChange: number;
}

export const useCreditCardData = (monthKey?: string) => {
    const archive=useArchivedMonths();
    const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
    const [allExpenses, setExpenses] = useState<Expense[]>([]);
    const expenses=useMemo(()=>rawOnly(allExpenses,archive.reports),[allExpenses,archive.reports]);
    const [allInvestments, setInvestments] = useState<Investment[]>([]);
    const investments=useMemo(()=>rawOnly(allInvestments,archive.reports),[allInvestments,archive.reports]);
    const [payments, setPayments] = useState<CreditCardPayment[]>([]);
    const [ious, setIous] = useState<Iou[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const waiting = new Set(["setPaymentMethods", "setExpenses", "setInvestments", "setPayments", "setIous"]);
        const ready = <Value,>(name: string, save: (value: Value) => void) => (value: Value) => {
            save(value);
            waiting.delete(name);
            if (!waiting.size) setLoading(false);
        };
        const methodsUnsub = subscribeToPaymentMethods(ready("setPaymentMethods", setPaymentMethods));
        const expensesUnsub = subscribeToExpenses(ready("setExpenses", setExpenses));
        const investmentsUnsub = subscribeToInvestments(ready("setInvestments", setInvestments));
        const paymentsUnsub = subscribeToCreditCardPayments(ready("setPayments", setPayments));
        const iousUnsub = subscribeToIous(ready("setIous", setIous));

        return () => {
            methodsUnsub();
            expensesUnsub();
            investmentsUnsub();
            paymentsUnsub();
            iousUnsub();
        };
    }, []);

    const creditCards = useMemo<CreditCardComputed[]>(() => {
        return paymentMethods
            .filter(method => method.isCreditCard)
            .map((method) => {
                const totalExpenseCharges = expenses
                    .filter(item => item.paymentMethod.id === method.id)
                    .reduce((sum, item) => sum + item.amount, 0);
                const totalInvestmentCharges = investments
                    .filter(item => item.paymentMethod?.id === method.id)
                    .reduce((sum, item) => sum + item.amount, 0);
                const totalCharges = totalExpenseCharges + totalInvestmentCharges + archivedCardCharges(archive.reports.values(),method.id);
                const totalPayments = payments
                    .filter(item => item.paymentMethod.id === method.id)
                    .reduce((sum, item) => sum + item.amount, 0);
                const totalRecoveries = ious
                    .filter(item => item.paymentMethod.id === method.id)
                    .reduce((sum, item) => sum + getIouRecoveredAmount(item), 0);
                const liabilityBalance = totalCharges - totalPayments - totalRecoveries;
                const amountUsed = Math.max(liabilityBalance, 0);
                const creditBalance = Math.max(-liabilityBalance, 0);
                const availableCredit = typeof method.creditLimit === "number"
                    ? method.creditLimit - amountUsed
                    : null;
                const monthlyExpenseCharges = monthKey
                    ? expenses
                        .filter(item => item.monthKey === monthKey && item.paymentMethod.id === method.id)
                        .reduce((sum, item) => sum + item.amount, 0)
                    : 0;
                const monthlyInvestmentCharges = monthKey
                    ? investments
                        .filter(item => item.monthKey === monthKey && item.paymentMethod?.id === method.id)
                        .reduce((sum, item) => sum + item.amount, 0)
                    : 0;
                const monthlyCharges = monthlyExpenseCharges + monthlyInvestmentCharges + (archive.reports.get(monthKey??"")?.cardDelta[method.id]??0)/100;
                const monthlyPayments = monthKey
                    ? payments
                        .filter(item => item.monthKey === monthKey && item.paymentMethod.id === method.id)
                        .reduce((sum, item) => sum + item.amount, 0)
                    : 0;
                return {
                    ...method,
                    amountUsed,
                    creditBalance,
                    liabilityBalance,
                    availableCredit,
                    isOverLimit: typeof method.creditLimit === "number"
                        ? amountUsed > method.creditLimit
                        : false,
                    monthlyCharges,
                    monthlyPayments,
                    monthlyNetChange: monthlyCharges - monthlyPayments - ious.filter(item=>item.createdMonthKey===monthKey && item.paymentMethod.id===method.id).reduce((sum,item)=>sum+getIouRecoveredAmount(item),0),
                };
            })
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }, [archive.reports, expenses, investments, ious, monthKey, paymentMethods, payments]);

    const paymentsByBankAccountId = useMemo<Record<string, number>>(() => {
        return payments.reduce<Record<string, number>>((acc, payment) => {
            acc[payment.bankAccount.id] = (acc[payment.bankAccount.id] ?? 0) + payment.amount;
            return acc;
        }, {});
    }, [payments]);

    const monthlyPaymentsByBankAccountId = useMemo<Record<string, number>>(() => {
        if (!monthKey) {
            return {};
        }

        return payments.reduce<Record<string, number>>((acc, payment) => {
            if (payment.monthKey !== monthKey) {
                return acc;
            }

            acc[payment.bankAccount.id] = (acc[payment.bankAccount.id] ?? 0) + payment.amount;
            return acc;
        }, {});
    }, [monthKey, payments]);

    const visibleCreditCards = useMemo(() => {
        if (!monthKey) {
            return creditCards.filter(card => !card.isArchived);
        }

        const getIouMonthKey = (iou: Iou) => iou.createdMonthKey || iou.expenseMonthKey;
        const referencedCardIds = new Set(Object.keys(archive.reports.get(monthKey)?.cardDelta??{}));
        expenses
            .filter(expense => expense.monthKey === monthKey)
            .forEach(expense => referencedCardIds.add(expense.paymentMethod.id));
        investments
            .filter(investment => investment.monthKey === monthKey && investment.paymentMethod?.id)
            .forEach(investment => referencedCardIds.add(investment.paymentMethod!.id));
        payments
            .filter(payment => payment.monthKey === monthKey)
            .forEach(payment => referencedCardIds.add(payment.paymentMethod.id));
        ious
            .filter(iou => getIouMonthKey(iou) === monthKey)
            .forEach(iou => referencedCardIds.add(iou.paymentMethod.id));

        return creditCards.filter(card => !card.isArchived || referencedCardIds.has(card.id));
    }, [archive.reports,creditCards, expenses, investments, ious, monthKey, payments]);

    return {
        loading: loading || archive.pending, archiveError:archive.error, archiveReports:archive.reports,
        creditCards,
        visibleCreditCards, expenses, investments, ious,
        payments,
        paymentsByBankAccountId,
        monthlyPaymentsByBankAccountId,
    };
};
