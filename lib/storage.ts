import {
  DEFAULT_CATEGORIES,
  DEFAULT_PREFERENCES,
  STORAGE_KEYS,
} from "@/lib/defaults";
import {
  AppPreferences,
  AppSnapshot,
  Category,
  Transaction,
} from "@/lib/types";

type LedgerDatabase = IDBDatabase;
type StorageMode = "indexeddb" | "localstorage";

const LOCAL_STORAGE_KEYS = {
  categories: "ledger-local-categories",
  transactions: "ledger-local-transactions",
  preferences: "ledger-local-preferences",
} as const;

const PREFERENCES_RECORD_ID = "app-preferences";
const INDEXED_DB_TIMEOUT_MS = 1200;

export async function getSnapshot(): Promise<AppSnapshot> {
  const [transactions, categories, preferences] = await Promise.all([
    transactionsRepository.getAll(),
    categoriesRepository.getAll(),
    preferencesRepository.get(),
  ]);

  return normalizeSnapshot({
    transactions,
    categories,
    preferences,
  });
}

export async function saveTransaction(entry: Transaction) {
  return transactionsRepository.save(entry);
}

export async function deleteTransaction(id: string) {
  return transactionsRepository.delete(id);
}

export async function saveCategory(category: Category) {
  return categoriesRepository.save(category);
}

export async function getPreferences() {
  return preferencesRepository.get();
}

export async function savePreferences(preferences: AppPreferences) {
  return preferencesRepository.save(preferences);
}

export function exportSnapshot(
  transactions: Transaction[],
  categories: Category[],
  preferences: AppPreferences,
): AppSnapshot {
  return normalizeSnapshot({
    transactions,
    categories,
    preferences,
  });
}

export async function importSnapshot(snapshot: AppSnapshot) {
  const normalized = normalizeSnapshot(snapshot);
  const mode = await resolveStorageMode();

  if (mode === "localstorage") {
    writeLocalSnapshot(normalized);
    return normalized;
  }

  const db = await openDatabase();
  const tx = db.transaction(
    [
      STORAGE_KEYS.transactionsStore,
      STORAGE_KEYS.categoriesStore,
      STORAGE_KEYS.preferencesStore,
    ],
    "readwrite",
  );
  const transactionStore = tx.objectStore(STORAGE_KEYS.transactionsStore);
  const categoryStore = tx.objectStore(STORAGE_KEYS.categoriesStore);
  const preferencesStore = tx.objectStore(STORAGE_KEYS.preferencesStore);

  transactionStore.clear();
  categoryStore.clear();
  preferencesStore.clear();

  normalized.transactions.forEach((transaction) => {
    transactionStore.put(transaction);
  });

  normalized.categories.forEach((category) => {
    categoryStore.put(category);
  });

  preferencesStore.put({
    id: PREFERENCES_RECORD_ID,
    ...normalized.preferences,
  });

  await transactionDone(tx);
  return getSnapshot();
}

const transactionsRepository = {
  async getAll() {
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      return readLocalSnapshot().transactions;
    }

    const db = await openDatabase();
    const store = db
      .transaction(STORAGE_KEYS.transactionsStore, "readonly")
      .objectStore(STORAGE_KEYS.transactionsStore);
    const transactions = await requestToPromise<Transaction[]>(store.getAll());
    return normalizeTransactions(transactions);
  },

  async save(entry: Transaction) {
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      const snapshot = readLocalSnapshot();
      const updated = normalizeSnapshot({
        ...snapshot,
        transactions: [...snapshot.transactions.filter((item) => item.id !== entry.id), entry],
      });
      writeLocalSnapshot(updated);
      return updated.transactions;
    }

    const db = await openDatabase();
    const tx = db.transaction(STORAGE_KEYS.transactionsStore, "readwrite");
    tx.objectStore(STORAGE_KEYS.transactionsStore).put(entry);
    await transactionDone(tx);
    return transactionsRepository.getAll();
  },

  async delete(id: string) {
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      const snapshot = readLocalSnapshot();
      const updated = normalizeSnapshot({
        ...snapshot,
        transactions: snapshot.transactions.filter((transaction) => transaction.id !== id),
      });
      writeLocalSnapshot(updated);
      return updated.transactions;
    }

    const db = await openDatabase();
    const tx = db.transaction(STORAGE_KEYS.transactionsStore, "readwrite");
    tx.objectStore(STORAGE_KEYS.transactionsStore).delete(id);
    await transactionDone(tx);
    return transactionsRepository.getAll();
  },
};

const categoriesRepository = {
  async getAll() {
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      return readLocalSnapshot().categories;
    }

    const db = await openDatabase();
    const store = db
      .transaction(STORAGE_KEYS.categoriesStore, "readonly")
      .objectStore(STORAGE_KEYS.categoriesStore);
    const categories = await requestToPromise<Category[]>(store.getAll());
    return normalizeCategories(categories);
  },

  async save(category: Category) {
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      const snapshot = readLocalSnapshot();
      const updated = normalizeSnapshot({
        ...snapshot,
        categories: [...snapshot.categories.filter((item) => item.id !== category.id), category],
      });
      writeLocalSnapshot(updated);
      return updated.categories;
    }

    const db = await openDatabase();
    const tx = db.transaction(STORAGE_KEYS.categoriesStore, "readwrite");
    tx.objectStore(STORAGE_KEYS.categoriesStore).put(category);
    await transactionDone(tx);
    return categoriesRepository.getAll();
  },
};

const preferencesRepository = {
  async get() {
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      return readLocalSnapshot().preferences;
    }

    const db = await openDatabase();
    const store = db
      .transaction(STORAGE_KEYS.preferencesStore, "readonly")
      .objectStore(STORAGE_KEYS.preferencesStore);
    const record = await requestToPromise<StoredPreferences | undefined>(
      store.get(PREFERENCES_RECORD_ID),
    );

    return normalizePreferences(record);
  },

  async save(preferences: AppPreferences) {
    const normalized = normalizePreferences(preferences);
    const mode = await resolveStorageMode();

    if (mode === "localstorage") {
      const snapshot = readLocalSnapshot();
      const updated = normalizeSnapshot({
        ...snapshot,
        preferences: normalized,
      });
      writeLocalSnapshot(updated);
      return updated.preferences;
    }

    const db = await openDatabase();
    const tx = db.transaction(STORAGE_KEYS.preferencesStore, "readwrite");
    tx.objectStore(STORAGE_KEYS.preferencesStore).put({
      id: PREFERENCES_RECORD_ID,
      ...normalized,
    });
    await transactionDone(tx);
    return normalized;
  },
};

type StoredPreferences = AppPreferences & { id: string };

async function resolveStorageMode(): Promise<StorageMode> {
  if (typeof window === "undefined") {
    return "indexeddb";
  }

  if (!supportsIndexedDb()) {
    return "localstorage";
  }

  try {
    await openDatabase();
    return "indexeddb";
  } catch (error) {
    console.error("Falling back to localStorage", error);
    return "localstorage";
  }
}

function supportsIndexedDb() {
  return typeof indexedDB !== "undefined";
}

function openDatabase(): Promise<LedgerDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      reject(new Error("IndexedDB open timed out"));
    }, INDEXED_DB_TIMEOUT_MS);

    const request = indexedDB.open(STORAGE_KEYS.databaseName, STORAGE_KEYS.databaseVersion);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORAGE_KEYS.transactionsStore)) {
        db.createObjectStore(STORAGE_KEYS.transactionsStore, { keyPath: "id" });
      }

      let categoryStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORAGE_KEYS.categoriesStore)) {
        categoryStore = db.createObjectStore(STORAGE_KEYS.categoriesStore, { keyPath: "id" });
      } else {
        categoryStore = request.transaction!.objectStore(STORAGE_KEYS.categoriesStore);
      }

      let preferencesStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORAGE_KEYS.preferencesStore)) {
        preferencesStore = db.createObjectStore(STORAGE_KEYS.preferencesStore, { keyPath: "id" });
      } else {
        preferencesStore = request.transaction!.objectStore(STORAGE_KEYS.preferencesStore);
      }

      seedDefaults(categoryStore, preferencesStore);
    };

    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      resolve(request.result);
    };

    request.onerror = () => {
      if (settled) {
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      reject(request.error);
    };

    request.onblocked = () => {
      if (settled) {
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error("IndexedDB open blocked"));
    };
  });
}

function seedDefaults(categoryStore: IDBObjectStore, preferencesStore: IDBObjectStore) {
  const categoryCountRequest = categoryStore.count();
  categoryCountRequest.onsuccess = () => {
    if (categoryCountRequest.result === 0) {
      DEFAULT_CATEGORIES.forEach((category) => categoryStore.put(category));
    }
  };

  const preferencesCountRequest = preferencesStore.count();
  preferencesCountRequest.onsuccess = () => {
    if (preferencesCountRequest.result === 0) {
      preferencesStore.put({
        id: PREFERENCES_RECORD_ID,
        ...DEFAULT_PREFERENCES,
      });
    }
  };
}

function readLocalSnapshot(): AppSnapshot {
  const transactions = readLocalValue<Transaction[]>(LOCAL_STORAGE_KEYS.transactions, []);
  const categories = readLocalValue<Category[]>(LOCAL_STORAGE_KEYS.categories, DEFAULT_CATEGORIES);
  const preferences = readLocalValue<AppPreferences>(
    LOCAL_STORAGE_KEYS.preferences,
    DEFAULT_PREFERENCES,
  );

  return normalizeSnapshot({ transactions, categories, preferences });
}

function writeLocalSnapshot(snapshot: AppSnapshot) {
  localStorage.setItem(LOCAL_STORAGE_KEYS.transactions, JSON.stringify(snapshot.transactions));
  localStorage.setItem(LOCAL_STORAGE_KEYS.categories, JSON.stringify(snapshot.categories));
  localStorage.setItem(LOCAL_STORAGE_KEYS.preferences, JSON.stringify(snapshot.preferences));
}

function readLocalValue<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (error) {
    console.error(`Could not read ${key} from localStorage`, error);
    return fallback;
  }
}

function normalizeSnapshot(snapshot: Partial<AppSnapshot>): AppSnapshot {
  return {
    transactions: normalizeTransactions(snapshot.transactions),
    categories: normalizeCategories(snapshot.categories),
    preferences: normalizePreferences(snapshot.preferences),
  };
}

function normalizeTransactions(transactions: Transaction[] | undefined) {
  return sortTransactions(transactions ?? []);
}

function normalizeCategories(categories: Category[] | undefined) {
  return sortCategories(categories?.length ? categories : DEFAULT_CATEGORIES);
}

function normalizePreferences(
  preferences: Partial<AppPreferences> | StoredPreferences | undefined,
): AppPreferences {
  return {
    activeTab: preferences?.activeTab ?? DEFAULT_PREFERENCES.activeTab,
    statsPeriod: preferences?.statsPeriod ?? DEFAULT_PREFERENCES.statsPeriod,
  };
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function sortTransactions(transactions: Transaction[]) {
  return [...transactions].sort(
    (left, right) =>
      right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
  );
}

function sortCategories(categories: Category[]) {
  return [...categories].sort((left, right) => left.name.localeCompare(right.name));
}
