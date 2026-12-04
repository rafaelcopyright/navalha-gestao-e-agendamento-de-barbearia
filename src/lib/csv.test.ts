import { describe, expect, it } from "vitest";
import type { CashEntry } from "../types";
import { cashCsv } from "./csv";

const entry: CashEntry = {
  id: "qa-expense",
  shopId: "qa-shop",
  date: "2026-11-28",
  description: "Reposição de produtos",
  amount: 2575,
  kind: "expense",
  appointmentId: null,
};

describe("exportação do caixa", () => {
  it("preserva o sinal das despesas e os centavos das receitas", () => {
    const output = cashCsv([
      entry,
      { ...entry, id: "qa-income", kind: "income", amount: 4500 },
    ]);
    expect(output.split("\r\n")).toEqual([
      '\uFEFF"Data";"Descrição";"Tipo";"Valor"',
      '"2026-11-28";"Reposição de produtos";"Saída";"-25.75"',
      '"2026-11-28";"Reposição de produtos";"Entrada";"45.00"',
    ]);
  });

  it.each(["=", "+", "-", "@", "\t", "\r", "\n"])(
    "neutraliza o prefixo %j da descrição sem remover seu conteúdo",
    (prefix) => {
      const description = `${prefix}123`;
      expect(cashCsv([{ ...entry, description }])).toContain(
        `"'${description}";"Saída";"-25.75"`,
      );
    },
  );

  it("mantém acentos, aspas, separadores e quebras dentro da descrição", () => {
    expect(
      cashCsv([{ ...entry, description: 'Óleo; "barba"\nReposição' }]),
    ).toContain('"Óleo; ""barba""\nReposição"');
  });
});
