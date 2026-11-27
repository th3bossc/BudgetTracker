import { useArchivedMonths } from "./use-archived-months";
import { Expense, Iou, PaymentChannelBudget, PaymentMethod } from "@/types/schema";
import { useEffect, useMemo, useState } from "react";
import { useFinanceConfig } from "./use-finance-config";
import { subscribeToExpenses } from "@/services/expense-service";
import { subscribeToReportingIous as subscribeToIous } from "@/services/iou-service";
import { subscribeToMonthlyPaymentChannelBudgets } from "@/services/payment-channel-budget-service";
import { getIouOutstandingAmount, getIouRecoveredAmount } from "@/utils/iou";

export interface PaymentChannelBudgetUsed {
    paymentMethod: PaymentMethod;
    amountUsed: number;
    budget: number;
    amountPending: number;
}

interface MonthlyPaymentChannelBudgetData {
    budgetUsed: PaymentChannelBudgetUsed[];
    loading: boolean;
}

export const useMonthlyPaymentChannelBudgetData = (monthKey: string): MonthlyPaymentChannelBudgetData => {
    const archive=useArchivedMonths();
    const frozen=archive.reports.get(monthKey);
    const linked=useMemo(()=>new Map(Array.from(archive.reports.values()).flatMap(report=>Object.entries(report.linkedExpenses))),[archive.reports]);
    const [computationLoading, setComputationLoading] = useState<boolean>(false);
    const [budgetUsed, setBudgetUsed] = useState<PaymentChannelBudgetUsed[]>([]);

    const {
        loading: configLoading,
        paymentMethods,
    } = useFinanceConfig();

    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [ious, setIous] = useState<Iou[]>([]);
    const [budgets, setBudgets] = useState<PaymentChannelBudget[]>([]);

    const loading = useMemo(() => computationLoading || configLoading, [computationLoading, configLoading]);

    useEffect(() => {
        const expensesUnsub = subscribeToExpenses(setExpenses);
        const iousUnsub = subscribeToIous(setIous);
        const budgetsUnsub = subscribeToMonthlyPaymentChannelBudgets(monthKey, setBudgets);

        return () => {
            expensesUnsub();
            iousUnsub();
            budgetsUnsub();
        };
    }, [monthKey]);

    useEffect(() => {
        if (configLoading)
            return;

        setComputationLoading(true);

        try {
            const getIouMonthKey = (iou: Iou) => iou.createdMonthKey || iou.expenseMonthKey;
            const budgetsByMethod = budgets.reduce<Record<string, number>>((acc, item) => {
                acc[item.paymentMethod.id] = item.amount;
                return acc;
            }, {});

            const expensesById = expenses.reduce<Record<string, Expense>>((acc, item) => {
                acc[item.id] = item;
                return acc;
            }, {});

            const iouRecoveredByMethod = ious.reduce<Record<string, number>>((acc, iou) => {
                if (getIouMonthKey(iou) !== monthKey)
                    return acc;

                const recovered = getIouRecoveredAmount(iou);
                const methodId = iou.reportingMethodId || linked.get(iou.expense.id)?.method || expensesById[iou.expense.id]?.paymentMethod.id || iou.paymentMethod.id;
                acc[methodId] = (acc[methodId] ?? 0) + recovered;
                return acc;
            }, {});

            const iouPendingByMethod = ious.reduce<Record<string, number>>((acc, iou) => {
                if (getIouMonthKey(iou) !== monthKey)
                    return acc;

                const expense = expensesById[iou.expense.id];
                const methodId = linked.get(iou.expense.id)?.method ?? expense?.paymentMethod.id;
                if (!methodId) return acc;
                const pending = getIouOutstandingAmount(iou);
                acc[methodId] = (acc[methodId] ?? 0) + pending;
                return acc;
            }, {});

            const referencedMethodIds = new Set([...Object.keys(frozen?.breakdown.paymentMethod??{}),...Object.keys(iouRecoveredByMethod),...Object.keys(iouPendingByMethod)]);
            budgets.forEach(budget => referencedMethodIds.add(budget.paymentMethod.id));
            expenses
                .filter(expense => expense.monthKey === monthKey)
                .forEach(expense => referencedMethodIds.add(expense.paymentMethod.id));
            ious
                .filter(iou => getIouMonthKey(iou) === monthKey)
                .forEach(iou => {
                    referencedMethodIds.add(iou.paymentMethod.id);
                    const expense = expensesById[iou.expense.id];
                    if (expense) referencedMethodIds.add(expense.paymentMethod.id);
                });

            const computed: PaymentChannelBudgetUsed[] = paymentMethods
                .filter(method => !method.isArchived || referencedMethodIds.has(method.id))
                .map(method => {
                const totalSpent = frozen ? (frozen.breakdown.paymentMethod[method.id]??0)/100 : expenses
                    .filter(item => item.monthKey === monthKey && item.paymentMethod.id === method.id)
                    .reduce((sum, item) => sum + item.amount, 0);

                const recovered = iouRecoveredByMethod[method.id] ?? 0;
                const pending = iouPendingByMethod[method.id] ?? 0;
                const amountUsed = totalSpent - recovered;

                return {
                    paymentMethod: frozen ? {...method,name:frozen.names['method/'+method.id]??method.name} : method,
                    amountUsed,
                    budget: frozen ? (frozen.limits['method/'+method.id]??0)/100 : budgetsByMethod[method.id] ?? 0,
                    amountPending: pending,
                };
                });

            setBudgetUsed(computed);
        } catch (error) {
            console.error("Error calculating payment channel budgets: ", error);
        } finally {
            setComputationLoading(false);
        }
    }, [linked, frozen, configLoading, monthKey, budgets, expenses, ious, paymentMethods]);

    return {
        budgetUsed,
        loading: loading || archive.pending,
    };
};
