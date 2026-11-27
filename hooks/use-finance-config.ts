import { useEffect, useState, useMemo } from "react";
import { subscribeToExpenseCategories } from "@/services/expense-category-service";
import { subscribeToIncomeSources } from "@/services/income-source-service";
import { subscribeToInvestmentTypes } from "@/services/investment-type-service";
import { BankAccount, ExpenseCategory, IncomeSource, InvestmentType, PaymentMethod } from "@/types/schema";
import { subscribeToPaymentMethods } from "@/services/payment-method-service";
import { subscribeToBankAccounts } from "@/services/bank-account-service";

export interface FinanceFilterData {
    loading: boolean;
    categories: ExpenseCategory[];
    incomeSources: IncomeSource[];
    investmentTypes: InvestmentType[];
    paymentMethods: PaymentMethod[];
    bankAccounts: BankAccount[];
    activeCategories: ExpenseCategory[];
    activeIncomeSources: IncomeSource[];
    activeInvestmentTypes: InvestmentType[];
    activePaymentMethods: PaymentMethod[];
    activeBankAccounts: BankAccount[];
}

export const useFinanceConfig = (): FinanceFilterData => {
    const [loading, setLoading] = useState(true);

    const [categories, setCategories] = useState<ExpenseCategory[]>([]);
    const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
    const [incomeSources, setIncomeSources] = useState<IncomeSource[]>([]);
    const [investmentTypes, setInvestmentTypes] = useState<InvestmentType[]>([]);
    const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);



    useEffect(() => {
        const waiting=new Set(["categories","sources","types","methods","banks"]);
        const ready=<T,>(key:string,save:(rows:T[])=>void)=>(rows:T[])=>{
            save(rows);waiting.delete(key);if(!waiting.size)setLoading(false);
        };
        const categoriesUnsub = subscribeToExpenseCategories(ready("categories",setCategories));
        const paymentMethodsUnsub = subscribeToPaymentMethods(ready("methods",setPaymentMethods));
        const incomeSourcesUnsub = subscribeToIncomeSources(ready("sources",setIncomeSources));
        const investmentTypesUnsub = subscribeToInvestmentTypes(ready("types",setInvestmentTypes));
        const bankAccountsUnsub = subscribeToBankAccounts(ready("banks",setBankAccounts));

        return () => {
            categoriesUnsub();
            paymentMethodsUnsub();
            incomeSourcesUnsub();
            investmentTypesUnsub();
            bankAccountsUnsub();
        }
    }, []);

    return useMemo(()=>{
    const sortByNewest = <T extends { createdAt: Date }>(items: T[]) => (
        [...items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    );
    const activeOnly = <T extends { isArchived?: boolean }>(items: T[]) => (
        items.filter(item => !item.isArchived)
    );

    const sortedCategories = sortByNewest(categories);
    const sortedIncomeSources = sortByNewest(incomeSources);
    const sortedInvestmentTypes = sortByNewest(investmentTypes);
    const sortedPaymentMethods = sortByNewest(paymentMethods);
    const sortedBankAccounts = sortByNewest(bankAccounts);

    return {
        loading,
        categories: sortedCategories,
        incomeSources: sortedIncomeSources,
        investmentTypes: sortedInvestmentTypes,
        paymentMethods: sortedPaymentMethods,
        bankAccounts: sortedBankAccounts,
        activeCategories: activeOnly(sortedCategories),
        activeIncomeSources: activeOnly(sortedIncomeSources),
        activeInvestmentTypes: activeOnly(sortedInvestmentTypes),
        activePaymentMethods: activeOnly(sortedPaymentMethods),
        activeBankAccounts: activeOnly(sortedBankAccounts),
    };
    },[loading,categories,incomeSources,investmentTypes,paymentMethods,bankAccounts]);
};
