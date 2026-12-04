import type { CashEntry } from "../types";

function cell(value: string, userText = false) {
  const safe = userText && /^[=+@\-\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function cashCsv(entries: CashEntry[]) {
  const header = ["Data", "Descrição", "Tipo", "Valor"].map((v) => cell(v));
  const rows = entries.map((entry) => [
    cell(entry.date),
    cell(entry.description, true),
    cell(entry.kind === "income" ? "Entrada" : "Saída"),
    cell(
      ((entry.kind === "income" ? entry.amount : -entry.amount) / 100).toFixed(
        2,
      ),
    ),
  ]);
  return "\uFEFF" + [header, ...rows].map((row) => row.join(";")).join("\r\n");
}
