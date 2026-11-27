import { useEffect, useMemo, useState } from "react";
import { useArchivedMonths } from "./use-archived-months";
import { rawOnly, archivedBankMovements } from "@/utils/archived-months";
import {
    AccountTransfer,
    BankAccount,
    BankAccountBalanceAdjustment,
    CreditCardPayment,
    Expense,
    Income,
    Iou,
    Investment,
    PaymentMethod,
} from "@/types/schema";
import { subscribeToBankAccounts } from "@/services/bank-account-service";
import { subscribeToIncomes } from "@/services/income-service";
import { subscribeToExpenses } from "@/services/expense-service";
import { subscribeToInvestments } from "@/services/investment-service";
import { subscribeToReportingIous as subscribeToIous } from "@/services/iou-service";
import { subscribeToAccountTransfers } from "@/services/account-transfer-service";
import { subscribeToPaymentMethods } from "@/services/payment-method-service";
import { subscribeToBankAccountBalanceAdjustments } from "@/services/bank-account-balance-adjustment-service";
import { subscribeToCreditCardPayments } from "@/services/credit-card-payment-service";
import { bankMovements, projection } from "@/utils/bank-ledger";
import { dateKey } from "@/utils/reminders";

export interface BankAccountComputed extends BankAccount {
    currentBalance: number;
    isBelowMinimum: boolean;
}

export interface AccountMonthlyFlow {
    incomeIn: number;
    expenseOut: number;
    investmentOut: number;
    creditCardPaymentOut: number;
    transferIn: number;
    transferOut: number;
    adjustmentNet: number;
    netFlow: number;
}

export const useBankAccountsData = (monthKey?: string) => {
    const archive=useArchivedMonths();
    const [accounts, setAccounts] = useState<BankAccount[]>([]);
    const [allIncomes, setIncomes] = useState<Income[]>([]);
    const incomes=useMemo(()=>rawOnly(allIncomes,archive.reports),[allIncomes,archive.reports]);
    const [allExpenses, setExpenses] = useState<Expense[]>([]);
    const expenses=useMemo(()=>rawOnly(allExpenses,archive.reports),[allExpenses,archive.reports]);
    const [allInvestments, setInvestments] = useState<Investment[]>([]);
    const investments=useMemo(()=>rawOnly(allInvestments,archive.reports),[allInvestments,archive.reports]);
    const [ious, setIous] = useState<Iou[]>([]);
    const [transfers, setTransfers] = useState<AccountTransfer[]>([]);
    const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
    const [creditCardPayments, setCreditCardPayments] = useState<CreditCardPayment[]>([]);
    const [adjustments, setAdjustments] = useState<BankAccountBalanceAdjustment[]>([]);
    const [initialLoading, setInitialLoading] = useState<boolean>(true);

    useEffect(() => {
        const waiting = new Set(["setAccounts", "setIncomes", "setExpenses", "setInvestments", "setIous", "setTransfers", "setPaymentMethods", "setCreditCardPayments", "setAdjustments"]);
        const ready = <Value,>(name: string, save: (value: Value) => void) => (value: Value) => {
            save(value);
            waiting.delete(name);
            if (!waiting.size) setInitialLoading(false);
        };
        const accountsUnsub = subscribeToBankAccounts(ready("setAccounts", setAccounts));
        const incomesUnsub = subscribeToIncomes(ready("setIncomes", setIncomes));
        const expensesUnsub = subscribeToExpenses(ready("setExpenses", setExpenses));
        const investmentsUnsub = subscribeToInvestments(ready("setInvestments", setInvestments));
        const iousUnsub = subscribeToIous(ready("setIous", setIous));
        const transfersUnsub = subscribeToAccountTransfers(ready("setTransfers", setTransfers));
        const methodsUnsub = subscribeToPaymentMethods(ready("setPaymentMethods", setPaymentMethods));
        const creditCardPaymentsUnsub = subscribeToCreditCardPayments(ready("setCreditCardPayments", setCreditCardPayments));
        const adjustmentsUnsub = subscribeToBankAccountBalanceAdjustments(ready("setAdjustments", setAdjustments));

        return () => {
            accountsUnsub();
            incomesUnsub();
            expensesUnsub();
            investmentsUnsub();
            iousUnsub();
            transfersUnsub();
            methodsUnsub();
            creditCardPaymentsUnsub();
            adjustmentsUnsub();
        };
    }, []);

    const paymentMethodMap = useMemo(() => {
        return paymentMethods.reduce<Record<string, PaymentMethod>>((acc, method) => {
            acc[method.id] = method;
            return acc;
        }, {});
    }, [paymentMethods]);

    const paymentMethodToAccountIdMap = useMemo(() => {
        return paymentMethods.reduce<Record<string, string>>((acc, method) => {
            const accountId = method.bankAccount?.id;
            if (accountId) {
                acc[method.id] = accountId;
            }

            return acc;
        }, {});
    }, [paymentMethods]);

    const movements = useMemo(() => [...archivedBankMovements(archive.reports.values()),...bankMovements({expenses,incomes,investments,paymentMethods,creditCardPayments,transfers,adjustments,ious})],[archive.reports,expenses,incomes,investments,paymentMethods,creditCardPayments,transfers,adjustments,ious]);
    const today = dateKey(new Date());
    const accountsWithBalance = useMemo<BankAccountComputed[]>(() => accounts.map(account=>{
        const currentBalance=projection(account.openingBalance,account.id,today,today,movements,[]).start/100;
        return {...account,currentBalance,isBelowMinimum:typeof account.minimumBalance==="number" && currentBalance<account.minimumBalance};
    }).sort((first,second)=>second.createdAt.getTime()-first.createdAt.getTime()),[accounts,today,movements]);

    const monthlyFlowByAccountId = useMemo<Record<string, AccountMonthlyFlow>>(() => {
        if (!monthKey) {
            return {};
        }

        const init: Record<string, AccountMonthlyFlow> = {};
        accounts.forEach((account) => {
            init[account.id] = {
                incomeIn: 0,
                expenseOut: 0,
                investmentOut: 0,
                creditCardPaymentOut: 0,
                transferIn: 0,
                transferOut: 0,
                adjustmentNet: 0,
                netFlow: 0,
            };
        });

        incomes.forEach((income) => {
            if (income.monthKey !== monthKey || !income.bankAccount?.id) {
                return;
            }

            const flow = init[income.bankAccount.id];
            if (!flow) {
                return;
            }

            flow.incomeIn += income.amount;
            flow.netFlow += income.amount;
        });

        expenses.forEach((expense) => {
            if (expense.monthKey !== monthKey) {
                return;
            }

            const accountId = paymentMethodToAccountIdMap[expense.paymentMethod.id];
            const method = paymentMethodMap[expense.paymentMethod.id];
            const flow = accountId ? init[accountId] : undefined;
            if (!flow || method?.isCreditCard) {
                return;
            }

            flow.expenseOut += expense.amount;
            flow.netFlow -= expense.amount;
        });

        investments.forEach((investment) => {
            if (investment.monthKey !== monthKey) {
                return;
            }

            const paymentMethodId = investment.paymentMethod?.id;
            if (!paymentMethodId) {
                return;
            }

            const accountId = paymentMethodToAccountIdMap[paymentMethodId];
            const method = paymentMethodMap[paymentMethodId];
            const flow = accountId ? init[accountId] : undefined;
            if (!flow || method?.isCreditCard) {
                return;
            }

            flow.investmentOut += investment.amount;
            flow.netFlow -= investment.amount;
        });

        creditCardPayments.forEach((payment) => {
            if (payment.monthKey !== monthKey) {
                return;
            }

            const flow = init[payment.bankAccount.id];
            if (!flow) {
                return;
            }

            flow.creditCardPaymentOut += payment.amount;
            flow.netFlow -= payment.amount;
        });

        transfers.forEach((transfer) => {
            if (transfer.monthKey !== monthKey) {
                return;
            }

            const fromFlow = init[transfer.fromBankAccount.id];
            if (fromFlow) {
                fromFlow.transferOut += transfer.amount;
                fromFlow.netFlow -= transfer.amount;
            }

            const toFlow = init[transfer.toBankAccount.id];
            if (toFlow) {
                toFlow.transferIn += transfer.amount;
                toFlow.netFlow += transfer.amount;
            }
        });

        adjustments.forEach((adjustment) => {
            if (adjustment.monthKey !== monthKey) {
                return;
            }

            const flow = init[adjustment.bankAccount.id];
            if (!flow) {
                return;
            }

            flow.adjustmentNet += adjustment.amount;
            flow.netFlow += adjustment.amount;
        });

        for (const row of movements) {
            if ((row.id.startsWith("ious/") || row.id.startsWith("repayments/")) && row.day.slice(0,7)===monthKey && init[row.bank]) init[row.bank].netFlow+=row.paise/100;
        }
        const summary=archive.reports.get(monthKey);
        if(summary)for(const [id,paise] of Object.entries(summary.bankDelta)){
            if(!init[id])continue;
            init[id].netFlow+=paise/100;init[id].incomeIn+=(summary.bankFlow.incomes[id]??0)/100;
            init[id].expenseOut+=(summary.bankFlow.expenses[id]??0)/100;init[id].investmentOut+=(summary.bankFlow.investments[id]??0)/100;
        }
        return init;
    }, [
        archive.reports,
        movements,
        monthKey,
        accounts,
        adjustments,
        creditCardPayments,
        expenses,
        incomes,
        investments,
        paymentMethodMap,
        paymentMethodToAccountIdMap,
        transfers,
    ]);

    const visibleAccounts = useMemo(() => {
        if (!monthKey) {
            return accountsWithBalance.filter(account => !account.isArchived);
        }

        const referencedAccountIds = new Set(Object.keys(archive.reports.get(monthKey)?.bankDelta??{}));
        incomes
            .filter(income => income.monthKey === monthKey && income.bankAccount?.id)
            .forEach(income => referencedAccountIds.add(income.bankAccount!.id));
        creditCardPayments
            .filter(payment => payment.monthKey === monthKey)
            .forEach(payment => referencedAccountIds.add(payment.bankAccount.id));
        transfers
            .filter(transfer => transfer.monthKey === monthKey)
            .forEach(transfer => {
                referencedAccountIds.add(transfer.fromBankAccount.id);
                referencedAccountIds.add(transfer.toBankAccount.id);
            });
        adjustments
            .filter(adjustment => adjustment.monthKey === monthKey)
            .forEach(adjustment => referencedAccountIds.add(adjustment.bankAccount.id));
        expenses
            .filter(expense => expense.monthKey === monthKey)
            .forEach(expense => {
                const accountId = paymentMethodToAccountIdMap[expense.paymentMethod.id];
                if (accountId) referencedAccountIds.add(accountId);
            });
        investments
            .filter(investment => investment.monthKey === monthKey && investment.paymentMethod?.id)
            .forEach(investment => {
                const accountId = paymentMethodToAccountIdMap[investment.paymentMethod!.id];
                if (accountId) referencedAccountIds.add(accountId);
            });
        ious.forEach(iou => {
            const iouMonthKey = iou.createdMonthKey || iou.expenseMonthKey;
            if (iouMonthKey !== monthKey) return;

            const accountId = iou.reportingBankId || paymentMethodToAccountIdMap[iou.paymentMethod.id];
            if (accountId) referencedAccountIds.add(accountId);
        });

        return accountsWithBalance.filter(account => !account.isArchived || referencedAccountIds.has(account.id));
    }, [
        accountsWithBalance,
        archive.reports,
        adjustments,
        creditCardPayments,
        expenses,
        incomes,
        investments,
        ious,
        monthKey,
        paymentMethodToAccountIdMap,
        transfers,
    ]);

    return {
        movements, paymentMethods,
        loading: initialLoading || archive.pending, archiveError:archive.error,
        accounts: visibleAccounts,
        archivedAccounts: accountsWithBalance.filter(account => account.isArchived),
        monthlyFlowByAccountId,
    };
};
