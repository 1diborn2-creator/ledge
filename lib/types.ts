export type TransactionType = "income" | "expense";
export type CategoryType = TransactionType;
export type TabId = "add" | "history" | "stats";
export type StatsPeriod = "current-month" | "all";

export type TransactionDraft = {
  type: TransactionType;
  amount: string;
  categoryId: string;
  source: string;
  note: string;
  date: string;
};

export type Transaction = {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  source: string;
  note: string;
  date: string;
  createdAt: string;
  updatedAt: string;
};

export type Category = {
  id: string;
  name: string;
  type: CategoryType;
  isDefault: boolean;
};

export type CategoryDefinition = Category;

export type AppPreferences = {
  activeTab: TabId;
  statsPeriod: StatsPeriod;
};

export type AppSnapshot = {
  categories: Category[];
  transactions: Transaction[];
  preferences: AppPreferences;
};

export type SummaryTotals = {
  incomeTotal: number;
  expenseTotal: number;
};

export type SummaryRow = {
  label: string;
  amount: number;
  share: number;
};

export type HistoryGroup = {
  label: string;
  total: number;
  items: Transaction[];
};

export type StatsState = {
  summary: SummaryTotals;
  expenseCategories: SummaryRow[];
  incomeSources: SummaryRow[];
};
