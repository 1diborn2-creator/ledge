"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_CATEGORIES,
  EMPTY_DRAFT,
  DEFAULT_PREFERENCES,
  TIME_FILTERS,
} from "@/lib/defaults";
import {
  Category,
  CategoryType,
  StatsPeriod,
  TabId,
  Transaction,
  TransactionDraft,
  TransactionType,
} from "@/lib/types";
import {
  deleteTransaction,
  exportSnapshot,
  getSnapshot,
  importSnapshot,
  saveCategory,
  savePreferences,
  saveTransaction,
} from "@/lib/storage";
import {
  buildCsvExport,
  createJsonDownload,
  downloadTextFile,
  parseImportedJson,
} from "@/lib/export";
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
} from "@/lib/format";
import {
  buildHistoryGroups,
  buildMonthlySummary,
  buildSourceSummary,
  buildStatsState,
  computeBalance,
} from "@/lib/stats";

const TAB_LABELS: Record<TabId, string> = {
  add: "Add",
  history: "History",
  stats: "Stats",
};

export function LedgerApp() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [draft, setDraft] = useState<TransactionDraft>(EMPTY_DRAFT);
  const [activeTab, setActiveTab] = useState<TabId>(DEFAULT_PREFERENCES.activeTab);
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>(DEFAULT_PREFERENCES.statsPeriod);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingTransactionId, setEditingTransactionId] = useState<string | null>(null);
  const [editingAmount, setEditingAmount] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const snapshot = await getSnapshot();

        if (cancelled) {
          return;
        }

        setTransactions(snapshot.transactions);
        setCategories(snapshot.categories.length ? snapshot.categories : DEFAULT_CATEGORIES);
        setActiveTab(snapshot.preferences.activeTab);
        setStatsPeriod(snapshot.preferences.statsPeriod);
        setDraft((current) => ({
          ...current,
          categoryId: pickDefaultCategory(snapshot.categories.length ? snapshot.categories : DEFAULT_CATEGORIES, current.type),
        }));
      } catch (loadError) {
        console.error(loadError);
        setError("Could not load your local data. Refresh and try again.");
      } finally {
        if (!cancelled) {
          setIsReady(true);
        }
      }
    }

    load();

    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js").catch((registrationError) => {
          console.error("Service worker registration failed", registrationError);
        });
      } else {
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
          .catch((registrationError) => {
            console.error("Service worker cleanup failed", registrationError);
          });

        if ("caches" in window) {
          caches
            .keys()
            .then((keys) => Promise.all(keys.filter((key) => key.startsWith("ledger-cache")).map((key) => caches.delete(key))))
            .catch((cacheError) => {
              console.error("Cache cleanup failed", cacheError);
            });
        }
      }
    }

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setDraft((current) => {
      if (categories.some((category) => category.id === current.categoryId && category.type === current.type)) {
        return current;
      }

      return {
        ...current,
        categoryId: pickDefaultCategory(categories, current.type),
      };
    });
  }, [categories]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    savePreferences({ activeTab, statsPeriod }).catch((preferencesError) => {
      console.error("Could not persist app preferences", preferencesError);
    });
  }, [activeTab, isReady, statsPeriod]);

  const statsState = useMemo(
    () => buildStatsState(transactions, categories, statsPeriod),
    [categories, statsPeriod, transactions],
  );

  const historyGroups = useMemo(() => buildHistoryGroups(transactions), [transactions]);
  const currentMonthSummary = useMemo(
    () => buildMonthlySummary(transactions, "current-month"),
    [transactions],
  );
  const currentBalance = useMemo(
    () => computeBalance(currentMonthSummary),
    [currentMonthSummary],
  );
  const statsBalance = useMemo(
    () => computeBalance(statsState.summary),
    [statsState.summary],
  );
  const recentSources = useMemo(
    () => buildSourceSummary(transactions, "all").slice(0, 3),
    [transactions],
  );

  const typeCategories = useMemo(
    () => categories.filter((category) => category.type === draft.type),
    [categories, draft.type],
  );

  async function handleSaveTransaction() {
    setError(null);

    const amount = Number.parseFloat(draft.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid amount greater than zero.");
      return;
    }

    if (!draft.categoryId) {
      setError("Choose a category before saving.");
      return;
    }

    const transaction: Transaction = {
      id: crypto.randomUUID(),
      type: draft.type,
      amount: Number(amount.toFixed(2)),
      categoryId: draft.categoryId,
      source: draft.source.trim(),
      note: draft.note.trim(),
      date: draft.date,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      const updatedTransactions = await saveTransaction(transaction);
      setTransactions(updatedTransactions);
      setDraft((current) => ({
        ...EMPTY_DRAFT,
        type: current.type,
        categoryId: pickDefaultCategory(categories, current.type),
      }));
    } catch (saveError) {
      console.error(saveError);
      setError("Could not save the transaction locally.");
    }
  }

  async function handleDeleteTransaction(id: string) {
    setError(null);

    try {
      const updatedTransactions = await deleteTransaction(id);
      setTransactions(updatedTransactions);
    } catch (deleteError) {
      console.error(deleteError);
      setError("Could not delete the transaction.");
    }
  }

  function startEditingAmount(transaction: Transaction) {
    setError(null);
    setEditingTransactionId(transaction.id);
    setEditingAmount(transaction.amount.toFixed(2));
  }

  function cancelEditingAmount() {
    setEditingTransactionId(null);
    setEditingAmount("");
  }

  async function handleSaveEditedAmount(transaction: Transaction) {
    setError(null);

    const amount = Number.parseFloat(editingAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid amount greater than zero.");
      return;
    }

    try {
      const updatedTransactions = await saveTransaction({
        ...transaction,
        amount: Number(amount.toFixed(2)),
        updatedAt: new Date().toISOString(),
      });
      setTransactions(updatedTransactions);
      cancelEditingAmount();
    } catch (saveError) {
      console.error(saveError);
      setError("Could not update the transaction amount.");
    }
  }

  async function handleCreateCategory(type: CategoryType) {
    const name = newCategoryName.trim();
    if (!name) {
      return;
    }

    const category: Category = {
      id: crypto.randomUUID(),
      name,
      type,
      isDefault: false,
    };

    try {
      const updatedCategories = await saveCategory(category);
      setCategories(updatedCategories);
      setNewCategoryName("");
      setDraft((current) => ({
        ...current,
        categoryId: current.type === type ? category.id : current.categoryId,
      }));
    } catch (categoryError) {
      console.error(categoryError);
      setError("Could not save the category.");
    }
  }

  async function handleExportJson() {
    const snapshot = exportSnapshot(transactions, categories, { activeTab, statsPeriod });
    downloadTextFile("ledger-backup.json", createJsonDownload(snapshot), "application/json");
  }

  async function handleExportCsv() {
    downloadTextFile("ledger-transactions.csv", buildCsvExport(transactions, categories), "text/csv;charset=utf-8");
  }

  async function handleImportChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const snapshot = parseImportedJson(text);
      if (!window.confirm("This will replace your current local data. Continue?")) {
        return;
      }

      const imported = await importSnapshot(snapshot);
      setTransactions(imported.transactions);
      setCategories(imported.categories);
      setStatsPeriod(imported.preferences.statsPeriod);
      setDraft((current) => ({
        ...current,
        categoryId: pickDefaultCategory(imported.categories, current.type),
      }));
      setError(null);
      setActiveTab("history");
    } catch (importError) {
      console.error(importError);
      setError("Import failed. Use a valid Ledger JSON backup.");
    }
  }

  function updateDraft<K extends keyof TransactionDraft>(key: K, value: TransactionDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function switchType(type: TransactionType) {
    setDraft((current) => ({
      ...current,
      type,
      categoryId: pickDefaultCategory(categories, type),
    }));
  }

  return (
    <main className="app-shell">
      <div className="app-surface">
        {!isReady ? (
          <section className="install-card">
            <div>
              <strong>Loading Ledger...</strong>
              <p>Preparing your local data and interface.</p>
            </div>
          </section>
        ) : null}

        <section className="hero-panel">
          <div className="hero-copy">
            <p className="eyebrow">Ledger</p>
            <h1>Track money without leaving your thumb zone.</h1>
            <p className="hero-subtle">
              Local-only, installable, and built for quick one-hand entry on iPhone.
            </p>
          </div>
          <div className="hero-balance">
            <div className="balance-primary">
              <span className="balance-label">{formatMonthLabel(new Date().toISOString())}</span>
              <strong className={getBalanceToneClass(currentBalance)}>{formatCurrency(currentBalance)}</strong>
            </div>
            <div className="balance-meta balance-breakdown">
              <span className="pill income-pill">
                <strong>+{formatCurrency(currentMonthSummary.incomeTotal)}</strong>
                <small>Income</small>
              </span>
              <span className="pill expense-pill">
                <strong>-{formatCurrency(currentMonthSummary.expenseTotal)}</strong>
                <small>Expense</small>
              </span>
            </div>
          </div>
        </section>

        {error ? <section className="error-card">{error}</section> : null}

        <section className="content-panel">
          {activeTab === "add" ? (
            <div className="tab-content">
              <section className="entry-intro">
                <strong>Add transaction</strong>
              </section>

              <section className="entry-card">
                <div className="segmented-control">
                  {(["expense", "income"] as TransactionType[]).map((type) => (
                    <button
                      key={type}
                      className={draft.type === type ? "is-active" : ""}
                      onClick={() => switchType(type)}
                      type="button"
                    >
                      {type === "expense" ? "Expense" : "Income"}
                    </button>
                  ))}
                </div>

                <label className="field amount-field">
                  <span>Amount</span>
                  <div className="amount-input-wrap">
                    <span className="amount-prefix">€</span>
                    <input
                      inputMode="decimal"
                      onChange={(event) => updateDraft("amount", event.target.value)}
                      placeholder="0.00"
                      value={draft.amount}
                    />
                    <span className="amount-suffix">EUR</span>
                  </div>
                </label>

                <div className="field-grid">
                  <label className="field">
                    <span>Category</span>
                    <select
                      onChange={(event) => updateDraft("categoryId", event.target.value)}
                      value={draft.categoryId}
                    >
                      {typeCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>Date</span>
                    <input
                      onChange={(event) => updateDraft("date", event.target.value)}
                      type="date"
                      value={draft.date}
                    />
                  </label>
                </div>

                <label className="field">
                  <span>Source</span>
                  <input
                    onChange={(event) => updateDraft("source", event.target.value)}
                    placeholder={draft.type === "expense" ? "Store, app, person" : "Client, employer, transfer"}
                    value={draft.source}
                  />
                </label>

                <label className="field">
                  <span>Note</span>
                  <textarea
                    onChange={(event) => updateDraft("note", event.target.value)}
                    placeholder="Optional comment"
                    rows={3}
                    value={draft.note}
                  />
                </label>

                <div className="save-button-bar">
                  <button className="save-button" onClick={handleSaveTransaction} type="button">
                    Save transaction
                  </button>
                </div>
              </section>

              <section className="manage-card">
                <div className="section-heading">
                  <div>
                    <strong>Categories</strong>
                    <p>Add your own categories without touching defaults.</p>
                  </div>
                </div>
                <div className="category-row">
                  <input
                    onChange={(event) => setNewCategoryName(event.target.value)}
                    placeholder={draft.type === "expense" ? "New expense category" : "New income category"}
                    value={newCategoryName}
                  />
                  <button onClick={() => handleCreateCategory(draft.type)} type="button">
                    Add
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {activeTab === "history" ? (
            <div className="tab-content">
              <section className="section-heading">
                <div>
                  <strong>History</strong>
                  <p>Recent entries grouped by day.</p>
                </div>
              </section>
              {historyGroups.length === 0 ? (
                <section className="empty-card">
                  <strong>No entries yet</strong>
                  <p>Start with one expense or income record and your timeline will appear here.</p>
                </section>
              ) : (
                historyGroups.map((group) => (
                  <section className="history-group" key={group.label}>
                    <header>
                      <strong>{group.label}</strong>
                      <span>{formatCurrency(group.total)}</span>
                    </header>
                    <div className="history-list">
                      {group.items.map((transaction) => {
                        const category = categories.find((item) => item.id === transaction.categoryId);

                        return (
                          <article className="history-item" key={transaction.id}>
                            <div>
                              <strong>{category?.name ?? "Category"}</strong>
                              <p>
                                {transaction.source || "No source"} {transaction.note ? `· ${transaction.note}` : ""}
                              </p>
                            </div>
                            <div className="history-meta">
                              {editingTransactionId === transaction.id ? (
                                <div className="history-edit-group">
                                  <input
                                    aria-label="Edit amount"
                                    className="history-amount-input"
                                    inputMode="decimal"
                                    onChange={(event) => setEditingAmount(event.target.value)}
                                    onKeyDown={(event) => {
                                      if (event.key === "Enter") {
                                        void handleSaveEditedAmount(transaction);
                                      }

                                      if (event.key === "Escape") {
                                        cancelEditingAmount();
                                      }
                                    }}
                                    value={editingAmount}
                                  />
                                  <div className="history-edit-actions">
                                    <button onClick={() => void handleSaveEditedAmount(transaction)} type="button">
                                      Save
                                    </button>
                                    <button onClick={cancelEditingAmount} type="button">
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  className={transaction.type === "income" ? "history-amount-button income-text" : "history-amount-button expense-text"}
                                  onClick={() => startEditingAmount(transaction)}
                                  type="button"
                                >
                                  {transaction.type === "income" ? "+" : "-"}
                                  {formatCurrency(transaction.amount)}
                                </button>
                              )}
                              <small>{formatDate(transaction.date)}</small>
                              <button className="history-delete-button" onClick={() => handleDeleteTransaction(transaction.id)} type="button">
                                Delete
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>
          ) : null}

          {activeTab === "stats" ? (
            <div className="tab-content">
              <section className="section-heading with-actions">
                <div>
                  <strong>Statistics</strong>
                  <p>Fast monthly review without dashboard overload.</p>
                </div>
                <div className="segmented-inline">
                  {TIME_FILTERS.map((period) => (
                    <button
                      className={statsPeriod === period.id ? "is-active" : ""}
                      key={period.id}
                      onClick={() => setStatsPeriod(period.id)}
                      type="button"
                    >
                      {period.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="stats-summary-grid">
                <article>
                  <span>Income</span>
                  <strong>{formatCurrency(statsState.summary.incomeTotal)}</strong>
                </article>
                <article>
                  <span>Expenses</span>
                  <strong>{formatCurrency(statsState.summary.expenseTotal)}</strong>
                </article>
                <article>
                  <span>Balance</span>
                  <strong className={getBalanceToneClass(statsBalance)}>{formatCurrency(statsBalance)}</strong>
                </article>
              </section>

              <section className="stats-card">
                <div className="section-heading">
                  <div>
                    <strong>Spending by category</strong>
                    <p>{statsPeriod === "current-month" ? "This month" : "All saved entries"}</p>
                  </div>
                </div>
                {statsState.expenseCategories.length === 0 ? (
                  <p className="empty-inline">No expense data for this filter.</p>
                ) : (
                  <div className="bar-list">
                    {statsState.expenseCategories.map((item) => (
                      <div className="bar-row" key={item.label}>
                        <div className="bar-copy">
                          <strong>{item.label}</strong>
                          <span>{formatCurrency(item.amount)}</span>
                        </div>
                        <div className="bar-track">
                          <div className="bar-fill expense-bar" style={{ width: `${item.share}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="stats-card">
                <div className="section-heading">
                  <div>
                    <strong>Income by source</strong>
                    <p>Where your money came from.</p>
                  </div>
                </div>
                {statsState.incomeSources.length === 0 ? (
                  <p className="empty-inline">No income data for this filter.</p>
                ) : (
                  <div className="bar-list">
                    {statsState.incomeSources.map((item) => (
                      <div className="bar-row" key={item.label}>
                        <div className="bar-copy">
                          <strong>{item.label}</strong>
                          <span>{formatCurrency(item.amount)}</span>
                        </div>
                        <div className="bar-track">
                          <div className="bar-fill income-bar" style={{ width: `${item.share}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="manage-card">
                <div className="section-heading">
                  <div>
                    <strong>Backup</strong>
                    <p>Export your local data or restore it later.</p>
                  </div>
                </div>
                <div className="action-grid">
                  <button onClick={handleExportJson} type="button">
                    Export JSON
                  </button>
                  <button onClick={handleExportCsv} type="button">
                    Export CSV
                  </button>
                  <button onClick={() => fileInputRef.current?.click()} type="button">
                    Import JSON
                  </button>
                  <input
                    accept="application/json"
                    className="sr-only"
                    onChange={handleImportChange}
                    ref={fileInputRef}
                    type="file"
                  />
                </div>
                <p className="backup-note">
                  Imports replace current local data after confirmation.
                </p>
              </section>
            </div>
          ) : null}
        </section>

        <nav className="bottom-nav" aria-label="Primary">
          {(Object.keys(TAB_LABELS) as TabId[]).map((tabId) => (
            <button
              className={activeTab === tabId ? "is-active" : ""}
              key={tabId}
              onClick={() => setActiveTab(tabId)}
              type="button"
            >
              <span>{TAB_LABELS[tabId]}</span>
            </button>
          ))}
        </nav>
      </div>
    </main>
  );
}

function pickDefaultCategory(categories: Category[], type: TransactionType) {
  return categories.find((category) => category.type === type)?.id ?? "";
}

function getBalanceToneClass(balance: number) {
  if (balance > 0) {
    return "balance-positive";
  }

  if (balance < 0) {
    return "balance-negative";
  }

  return "balance-neutral";
}
