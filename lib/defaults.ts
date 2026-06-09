import { AppPreferences, Category, StatsPeriod, TransactionDraft } from "@/lib/types";

export const STORAGE_KEYS = {
  databaseName: "ledger-store",
  databaseVersion: 2,
  categoriesStore: "categories",
  transactionsStore: "transactions",
  preferencesStore: "preferences",
} as const;

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "expense-food", name: "Food", type: "expense", isDefault: true },
  { id: "expense-transport", name: "Transport", type: "expense", isDefault: true },
  { id: "expense-home", name: "Home", type: "expense", isDefault: true },
  { id: "expense-health", name: "Health", type: "expense", isDefault: true },
  { id: "expense-subscriptions", name: "Subscriptions", type: "expense", isDefault: true },
  { id: "income-salary", name: "Salary", type: "income", isDefault: true },
  { id: "income-freelance", name: "Freelance", type: "income", isDefault: true },
  { id: "income-transfer", name: "Transfer", type: "income", isDefault: true },
  { id: "income-other", name: "Other", type: "income", isDefault: true },
];

export const EMPTY_DRAFT: TransactionDraft = {
  type: "expense",
  amount: "",
  categoryId: "expense-food",
  source: "",
  note: "",
  date: new Date().toISOString().slice(0, 10),
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  activeTab: "add",
  statsPeriod: "current-month",
};

export const TIME_FILTERS: Array<{ id: StatsPeriod; label: string }> = [
  { id: "current-month", label: "Month" },
  { id: "all", label: "All" },
];
