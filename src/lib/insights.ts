import type { Appointment, Snapshot } from "../types";
import { addDays, nowMinutes, today } from "./domain";

export function businessSummary(s: Snapshot, days: number) {
  const to = today(s.shop.timezone);
  const from = addDays(to, 1 - days);
  const cash = s.cash.filter((e) => e.date >= from && e.date <= to);
  const completed = s.appointments.filter(
    (a) => a.status === "completed" && a.date >= from && a.date <= to,
  );
  const income = cash
    .filter((e) => e.kind === "income")
    .reduce((v, e) => v + e.amount, 0);
  const expense = cash
    .filter((e) => e.kind === "expense")
    .reduce((v, e) => v + e.amount, 0);
  return {
    from,
    to,
    income,
    expense,
    balance: income - expense,
    completed,
    ticket: completed.length
      ? Math.round(
          completed.reduce((v, a) => v + a.price, 0) / completed.length,
        )
      : 0,
    daily: Array.from({ length: days }, (_, i) => {
      const date = addDays(from, i);
      return {
        date,
        income: cash
          .filter((e) => e.date === date && e.kind === "income")
          .reduce((v, e) => v + e.amount, 0),
      };
    }),
  };
}

export function customerHistory(s: Snapshot) {
  const date = today(s.shop.timezone);
  const groups = new Map<string, Appointment[]>();
  for (const a of s.appointments) {
    if (a.customer === "Horário ocupado") continue;
    const key =
      a.phone.replace(/\D/g, "") || a.customer.trim().toLocaleLowerCase();
    groups.set(key, [...(groups.get(key) || []), a]);
  }
  return [...groups.entries()]
    .map(([id, appointments]) => {
      appointments.sort(
        (a, b) => b.date.localeCompare(a.date) || b.start - a.start,
      );
      const completed = appointments.filter((a) => a.status === "completed");
      const lastVisit = completed[0]?.date || null;
      const upcoming = appointments
        .filter(
          (a) =>
            a.status === "confirmed" &&
            (a.date > date ||
              (a.date === date && a.end > nowMinutes(s.shop.timezone))),
        )
        .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
      return {
        id,
        name: appointments[0].customer,
        phone: appointments[0].phone,
        appointments,
        visits: completed.length,
        spent: completed.reduce((v, a) => v + a.price, 0),
        lastVisit,
        upcoming,
        needsReturn: Boolean(
          lastVisit && lastVisit <= addDays(date, -21) && !upcoming,
        ),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
