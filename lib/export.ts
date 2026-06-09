import { DEFAULT_PREFERENCES } from "@/lib/defaults";
import { AppSnapshot, Category, Transaction } from "@/lib/types";

export function createJsonDownload(snapshot: AppSnapshot) {
  return JSON.stringify(snapshot, null, 2);
}

export function buildCsvExport(transactions: Transaction[], categories: Category[]) {
  const headers = ["id", "type", "amount", "category", "source", "note", "date", "createdAt", "updatedAt"];
  const rows = transactions.map((transaction) => {
    const category = categories.find((item) => item.id === transaction.categoryId)?.name ?? "";
    return [
      transaction.id,
      transaction.type,
      transaction.amount.toFixed(2),
      escapeCsvField(category),
      escapeCsvField(transaction.source),
      escapeCsvField(transaction.note),
      transaction.date,
      transaction.createdAt,
      transaction.updatedAt,
    ].join(",");
  });

  return [headers.join(","), ...rows].join("\n");
}

export function parseImportedJson(text: string): AppSnapshot {
  const data = JSON.parse(text) as Partial<AppSnapshot>;

  if (!data || !Array.isArray(data.transactions) || !Array.isArray(data.categories)) {
    throw new Error("Invalid snapshot shape");
  }

  return {
    transactions: data.transactions,
    categories: data.categories,
    preferences: data.preferences ?? DEFAULT_PREFERENCES,
  };
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function escapeCsvField(value: string) {
  const escaped = value.replaceAll('"', '""');
  return `"${escaped}"`;
}
