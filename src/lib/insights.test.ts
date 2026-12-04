import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemo } from "./demo";
import { businessSummary, customerHistory } from "./insights";
import type { Appointment, Snapshot } from "../types";

let s: Snapshot;
const appointment = (patch: Partial<Appointment> = {}): Appointment => ({
  id: "a",
  shopId: "demo-navalha",
  barberId: "b1",
  serviceId: "s1",
  clientId: null,
  customer: "Cliente Teste",
  phone: "(11) 99999-1234",
  date: "2026-11-10",
  start: 540,
  end: 570,
  price: 4500,
  status: "completed",
  note: "",
  ...patch,
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T12:00:00-03:00"));
  s = createDemo();
  s.appointments = [];
  s.cash = [];
});
afterEach(() => vi.useRealTimers());
describe("indicadores do negócio", () => {
  it("separa caixa de serviços, respeita o período e inclui dias sem entradas", () => {
    s.cash = [
      {
        id: "income",
        shopId: s.shop.id,
        date: "2026-11-26",
        description: "Entrada",
        amount: 10000,
        kind: "income",
        appointmentId: null,
      },
      {
        id: "expense",
        shopId: s.shop.id,
        date: "2026-12-02",
        description: "Saída",
        amount: 2500,
        kind: "expense",
        appointmentId: null,
      },
      {
        id: "old",
        shopId: s.shop.id,
        date: "2026-11-25",
        description: "Anterior",
        amount: 9999,
        kind: "income",
        appointmentId: null,
      },
    ];
    s.appointments = [
      appointment({ date: "2026-11-26" }),
      appointment({ id: "b", date: "2026-12-02", price: 7500 }),
      appointment({
        id: "c",
        date: "2026-12-02",
        status: "cancelled",
        price: 9000,
      }),
    ];
    const result = businessSummary(s, 7);
    expect(result).toMatchObject({
      from: "2026-11-26",
      to: "2026-12-02",
      income: 10000,
      expense: 2500,
      balance: 7500,
      ticket: 6000,
    });
    expect(result.daily).toHaveLength(7);
    expect(result.daily[1].income).toBe(0);
    expect(result.completed).toHaveLength(2);
  });
  it("mostra zero sem gerar NaN quando não há movimentação", () => {
    expect(businessSummary(s, 30)).toMatchObject({
      ticket: 0,
      income: 0,
      expense: 0,
      balance: 0,
    });
  });
});
describe("histórico dos clientes", () => {
  it("agrupa telefone formatado, soma apenas concluídos e identifica retorno", () => {
    s.appointments = [
      appointment(),
      appointment({
        id: "b",
        phone: "11999991234",
        status: "cancelled",
        price: 9900,
      }),
    ];
    expect(customerHistory(s)).toHaveLength(1);
    expect(customerHistory(s)[0]).toMatchObject({
      visits: 1,
      spent: 4500,
      lastVisit: "2026-11-10",
      needsReturn: true,
    });
  });
  it("reserva futura retira cliente do acompanhamento; reserva passada não", () => {
    s.appointments = [
      appointment(),
      appointment({ id: "old-today", date: "2026-12-02", status: "confirmed" }),
    ];
    expect(customerHistory(s)[0].needsReturn).toBe(true);
    s.appointments.push(
      appointment({ id: "future", date: "2026-12-03", status: "confirmed" }),
    );
    expect(customerHistory(s)[0]).toMatchObject({
      needsReturn: false,
      upcoming: { id: "future" },
    });
  });
  it("não cria clientes a partir de dados mascarados", () => {
    s.appointments = [appointment({ customer: "Horário ocupado", phone: "" })];
    expect(customerHistory(s)).toEqual([]);
  });
});
