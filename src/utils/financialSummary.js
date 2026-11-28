const amount = (value) => Number(value || 0);

const sumBy = (rows, selector) => (rows || []).reduce((sum, row) => sum + selector(row), 0);

const printOrderRemaining = (order) => Math.max(
  0,
  amount(order.total_amount) - amount(order.deposit) - amount(order.wallet_used),
);

export function calculateFinancialSummary({
  payments = [],
  orders = [],
  storeOrders = [],
  expenses = [],
  packageTransactions = [],
} = {}) {
  const printCollected = sumBy(payments, (payment) => amount(payment.amount));
  const storeCollected = sumBy(storeOrders, (order) => amount(order.amount_paid));
  const packageCollected = sumBy(
    packageTransactions.filter((transaction) => transaction.type === 'package_charge' || transaction.type === 'package_add'),
    (transaction) => amount(transaction.amount_value),
  );

  const collectedIncome = printCollected + storeCollected + packageCollected;
  const totalExpenses = sumBy(expenses, (expense) => amount(expense.amount));
  const netCollected = collectedIncome - totalExpenses;

  const printDebt = sumBy(orders, printOrderRemaining);
  const deliveredPrintDebt = sumBy(
    orders.filter((order) => order.status === 'delivered'),
    printOrderRemaining,
  );
  const storeDebt = sumBy(storeOrders, (order) => Math.max(
    0,
    amount(order.total_amount) - amount(order.amount_paid) - amount(order.points_used_amount),
  ));
  const totalDebt = printDebt + storeDebt;

  return {
    printCollected,
    storeCollected,
    packageCollected,
    collectedIncome,
    totalExpenses,
    netCollected,
    printDebt,
    deliveredPrintDebt,
    storeDebt,
    totalDebt,
    expectedNet: netCollected + totalDebt,
  };
}
