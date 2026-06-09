import {
  Category,
  HistoryGroup,
  StatsPeriod,
  StatsState,
  SummaryRow,
  SummaryTotals,
  Transaction,
} from "@/lib/types";

export function buildStatsState(
  transactions: Transaction[],
  categories: Category[],
  period: StatsPeriod,
): StatsState {
  const filtered = filterTransactionsByPeriod(transactions, period);
  const summary = buildTotals(filtered);
  const expenseCategories = summarizeExpensesByCategory(filtered, categories, summary.expenseTotal);
  const incomeSources = summarizeIncomeBySource(filtered, summary.incomeTotal);

  return {
    summary,
    expenseCategories,
    incomeSources,
  };
}

export function buildMonthlySummary(transactions: Transaction[], period: StatsPeriod): SummaryTotals {
  return buildTotals(filterTransactionsByPeriod(transactions, period));
}

export function buildSourceSummary(transactions: Transaction[], period: StatsPeriod): SummaryRow[] {
  const filtered = filterTransactionsByPeriod(transactions, period).filter((transaction) => transaction.type === "income");
  const total = filtered.reduce((sum, transaction) => sum + transaction.amount, 0);
  return rollupRows(filtered, (transaction) => transaction.source || "Unlabeled", total);
}

export function buildHistoryGroups(transactions: Transaction[]): HistoryGroup[] {
  const grouped = new Map<string, Transaction[]>();

  [...transactions]
    .sort((left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt))
    .forEach((transaction) => {
      const key = transaction.date;
      const current = grouped.get(key) ?? [];
      current.push(transaction);
      grouped.set(key, current);
    });

  return [...grouped.entries()].map(([date, items]) => ({
    label: new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date(date)),
    total: items.reduce(
      (sum, item) => sum + (item.type === "income" ? item.amount : item.amount * -1),
      0,
    ),
    items,
  }));
}

export function computeBalance(summary: SummaryTotals) {
  return summary.incomeTotal - summary.expenseTotal;
}

function buildTotals(transactions: Transaction[]): SummaryTotals {
  return transactions.reduce<SummaryTotals>(
    (totals, transaction) => {
      if (transaction.type === "income") {
        totals.incomeTotal += transaction.amount;
      } else {
        totals.expenseTotal += transaction.amount;
      }
      return totals;
    },
    { incomeTotal: 0, expenseTotal: 0 },
  );
}

function summarizeExpensesByCategory(
  transactions: Transaction[],
  categories: Category[],
  total: number,
) {
  const expenseTransactions = transactions.filter((transaction) => transaction.type === "expense");
  return rollupRows(
    expenseTransactions,
    (transaction) =>
      categories.find((category) => category.id === transaction.categoryId)?.name ?? "Uncategorized",
    total,
  );
}

function summarizeIncomeBySource(transactions: Transaction[], total: number) {
  const incomeTransactions = transactions.filter((transaction) => transaction.type === "income");
  return rollupRows(incomeTransactions, (transaction) => transaction.source || "Unlabeled", total);
}

function rollupRows(
  transactions: Transaction[],
  getLabel: (transaction: Transaction) => string,
  total: number,
): SummaryRow[] {
  const grouped = new Map<string, number>();

  transactions.forEach((transaction) => {
    const label = getLabel(transaction);
    grouped.set(label, (grouped.get(label) ?? 0) + transaction.amount);
  });

  return [...grouped.entries()]
    .map(([label, amount]) => ({
      label,
      amount,
      share: total > 0 ? Math.max(8, Math.round((amount / total) * 100)) : 0,
    }))
    .sort((left, right) => right.amount - left.amount);
}

function filterTransactionsByPeriod(transactions: Transaction[], period: StatsPeriod) {
  if (period === "all") {
    return transactions;
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const prefix = `${year}-${month}`;

  return transactions.filter((transaction) => transaction.date.startsWith(prefix));
}
