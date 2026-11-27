import { toPaise } from "./month-report.ts";

export const ledgerFamilies = [
  "expenses",
  "incomes",
  "investments",
  "creditCardPayments",
  "accountTransfers",
  "bankAccountBalanceAdjustments",
  "ious",
  "repayments",
] as const;
export type LedgerFamily = (typeof ledgerFamilies)[number];
type Ref = { id: string };
type Row = {
  id?: string;
  amount?: number;
  amountPaise?: number;
  paymentMethod?: Ref;
  bankAccount?: Ref;
  fromBankAccount?: Ref;
  toBankAccount?: Ref;
  destination?: string;
  destinationId?: string;
  legacyRecoveredPaise?: number;
  initialAmount?: number;
  amountLeft?: number;
};
export type Method = { id: string; bankAccount?: Ref; isCreditCard?: boolean };
export type Closing = {
  bank: Record<string, number>;
  card: Record<string, number>;
};
export const blankClosing = (): Closing => ({ bank: {}, card: {} });
export function addClosing(
  map: Record<string, number>,
  id: string | undefined,
  value: number,
) {
  if (!id || !Number.isSafeInteger(value))
    throw new Error("Missing account or invalid amount.");
  const sum = (Object.hasOwn(map, id) ? map[id] : 0) + value;
  if (!Number.isSafeInteger(sum))
    throw new Error("Balance exceeds the supported range.");
  Object.defineProperty(map, id, {
    value: sum,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
export function addMovement(
  total: Closing,
  family: LedgerFamily,
  row: Row,
  methods: Map<string, Method>,
  includeBank = true,
) {
  const bank = (id: string | undefined, v: number) => {
    if (includeBank) addClosing(total.bank, id, v);
  };
  const card = (id: string | undefined, v: number) =>
    addClosing(total.card, id, v);
  function method() {
    const m = row.paymentMethod && methods.get(row.paymentMethod.id);
    if (!m) throw new Error("Unresolved payment method.");
    return m;
  }
  if (family === "ious") {
    const amount =
      row.legacyRecoveredPaise ??
      Math.max(
        0,
        toPaise(row.initialAmount ?? row.amountLeft ?? 0) -
          toPaise(row.amountLeft ?? 0),
      );
    if (amount) {
      const m = method();
      if (m.isCreditCard) card(m.id, -amount);
      else if (m.bankAccount) bank(m.bankAccount.id, amount);
    }
    return;
  }
  const amount = row.amountPaise ?? toPaise(row.amount!);
  switch (family) {
    case "expenses":
    case "investments": {
      if (family === "investments" && !row.paymentMethod) break;
      const m = method();
      if (m.isCreditCard) card(m.id, amount);
      else if (m.bankAccount) bank(m.bankAccount.id, -amount);
      break;
    }
    case "incomes":
      if (row.bankAccount) bank(row.bankAccount.id, amount);
      break;
    case "accountTransfers":
      bank(row.fromBankAccount?.id, -amount);
      bank(row.toBankAccount?.id, amount);
      break;
    case "bankAccountBalanceAdjustments":
      bank(row.bankAccount?.id, amount);
      break;
    case "creditCardPayments":
      bank(row.bankAccount?.id, -amount);
      card(row.paymentMethod?.id, -amount);
      break;
    case "repayments":
      if (row.destination === "bankAccounts") bank(row.destinationId, amount);
      else if (row.destination === "paymentMethods")
        card(row.destinationId, -amount);
      else throw new Error("Missing repayment destination.");
  }
}
