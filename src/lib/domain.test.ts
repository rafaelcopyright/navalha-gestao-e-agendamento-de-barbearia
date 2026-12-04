import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemo, demoIdentity } from "./demo";
import {
  applyCommand,
  slots,
  validateAppointment,
  validateAvailability,
} from "./domain";
import type { Appointment, Availability, Snapshot } from "../types";

let s: Snapshot;
const appointment = (patch: Partial<Appointment> = {}): Appointment => ({
  id: "new-id",
  shopId: "demo-navalha",
  barberId: "b1",
  serviceId: "s1",
  clientId: null,
  customer: "Cliente Teste",
  phone: "11912345678",
  date: "2026-12-01",
  start: 540,
  end: 570,
  price: 1,
  status: "confirmed",
  note: "",
  ...patch,
});
const availability = (patch: Partial<Availability> = {}): Availability => ({
  id: "av1",
  shopId: "demo-navalha",
  barberId: "b1",
  date: "2026-12-01",
  start: 540,
  end: 1140,
  closed: false,
  breakStart: null,
  breakEnd: null,
  ...patch,
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T12:00:00-03:00"));
  s = createDemo();
  s.appointments = [];
  s.cash = [];
});
describe("regras de agendamento", () => {
  it("reserva sem confiar no preço enviado e é idempotente", () => {
    const a = appointment();
    const next = applyCommand(s, { type: "book", appointment: a });
    expect(next.appointments[0].price).toBe(4500);
    expect(
      applyCommand(next, { type: "book", appointment: a }).appointments,
    ).toHaveLength(1);
  });
  it("recusa sobreposição, inclusive quando engloba outra reserva", () => {
    s.appointments = [appointment()];
    expect(() =>
      validateAppointment(
        s,
        appointment({ id: "other", start: 555, end: 585 }),
      ),
    ).toThrow("ocupado");
    expect(() =>
      validateAppointment(
        s,
        appointment({ id: "other", serviceId: "s3", start: 540, end: 600 }),
      ),
    ).toThrow("ocupado");
  });
  it("permite horários consecutivos e profissionais diferentes", () => {
    s.appointments = [appointment()];
    expect(() =>
      validateAppointment(
        s,
        appointment({ id: "other", start: 570, end: 600 }),
      ),
    ).not.toThrow();
    expect(() =>
      validateAppointment(s, appointment({ id: "other", barberId: "b2" })),
    ).not.toThrow();
  });
  it("permite reutilizar um horário cancelado", () => {
    s.appointments = [appointment({ status: "cancelled" })];
    expect(() =>
      validateAppointment(s, appointment({ id: "other" })),
    ).not.toThrow();
  });
  it.each([
    { start: 600, end: 570 },
    { start: 540, end: 540 },
  ])("recusa horários invertidos ou iguais %o", (a) =>
    expect(() => validateAppointment(s, appointment(a))).toThrow("término"),
  );
  it("recusa antes da abertura e serviço terminando depois do fechamento", () => {
    expect(() =>
      validateAppointment(s, appointment({ start: 525, end: 555 })),
    ).toThrow("expediente");
    expect(() =>
      validateAppointment(s, appointment({ start: 1125, end: 1155 })),
    ).toThrow("expediente");
  });
  it("recusa domingo, passado, duração alterada e telefone inválido", () => {
    expect(() =>
      validateAppointment(s, appointment({ date: "2026-11-29" })),
    ).toThrow("expediente");
    expect(() =>
      validateAppointment(s, appointment({ date: "2026-11-27" })),
    ).toThrow("passou");
    expect(() => validateAppointment(s, appointment({ end: 600 }))).toThrow(
      "duração",
    );
    expect(() => validateAppointment(s, appointment({ phone: "123" }))).toThrow(
      "telefone",
    );
  });
  it("não oferece horários em pausa", () => {
    s.availability = [availability({ breakStart: 600, breakEnd: 660 })];
    const available = slots(s, "b1", "s1", "2026-12-01");
    expect(available).toContain(570);
    expect(available).not.toContain(585);
    expect(available).not.toContain(630);
    expect(available).toContain(660);
  });
  it("recusa reserva em outro tenant", () =>
    expect(() =>
      validateAppointment(s, appointment({ shopId: "another-shop" })),
    ).toThrow("disponíveis"));
  it("recusa reserva do barbeiro para outro profissional", () => {
    s.identity = demoIdentity("barber");
    expect(() =>
      validateAppointment(s, appointment({ barberId: "b2" })),
    ).toThrow("própria agenda");
  });
  it("reagenda de forma atômica e mantém a reserva antiga se houver conflito", () => {
    s.appointments = [
      appointment(),
      appointment({ id: "occupied", start: 600, end: 630 }),
    ];
    expect(() =>
      applyCommand(s, {
        type: "reschedule",
        appointment: appointment({ start: 600, end: 630 }),
      }),
    ).toThrow("ocupado");
    expect(s.appointments[0].start).toBe(540);
    const moved = applyCommand(s, {
      type: "reschedule",
      appointment: appointment({ start: 660, end: 690 }),
    });
    expect(moved.appointments).toHaveLength(2);
    expect(moved.appointments[0].start).toBe(660);
  });
  it("não permite reagendar reserva alheia ou finalizada", () => {
    s.appointments = [appointment({ clientId: "other" })];
    s.identity = demoIdentity("client");
    expect(() =>
      applyCommand(s, { type: "reschedule", appointment: appointment() }),
    ).toThrow("não pode");
    s.identity = demoIdentity("owner");
    s.appointments[0].status = "completed";
    expect(() =>
      applyCommand(s, { type: "reschedule", appointment: appointment() }),
    ).toThrow("finalizado");
  });
});
describe("disponibilidade e caixa", () => {
  it("recusa pausa invertida ou parcial", () => {
    expect(() =>
      validateAvailability(s, availability({ breakStart: 700, breakEnd: 600 })),
    ).toThrow("término");
    expect(() =>
      validateAvailability(s, availability({ breakStart: 700 })),
    ).toThrow("início e o fim");
  });
  it("não permite encurtar expediente, inserir pausa ou fechar sobre reserva", () => {
    s.appointments = [appointment()];
    expect(() => validateAvailability(s, availability({ start: 600 }))).toThrow(
      "Já existem",
    );
    expect(() =>
      validateAvailability(s, availability({ closed: true })),
    ).toThrow("Já existem");
    expect(() =>
      validateAvailability(s, availability({ breakStart: 540, breakEnd: 600 })),
    ).toThrow("Já existem");
  });
  it("barbeiro só altera sua disponibilidade; cliente não altera nenhuma", () => {
    s.identity = demoIdentity("barber");
    expect(() =>
      validateAvailability(s, availability({ barberId: "b2" })),
    ).toThrow("própria agenda");
    s.identity = demoIdentity("client");
    expect(() => validateAvailability(s, availability())).toThrow(
      "própria agenda",
    );
  });
  it("concluir gera uma única entrada mesmo repetindo a ação", () => {
    s.appointments = [appointment({ date: "2026-11-28", price: 4500 })];
    const next = applyCommand(s, {
      type: "status",
      id: "new-id",
      status: "completed",
    });
    const repeated = applyCommand(next, {
      type: "status",
      id: "new-id",
      status: "completed",
    });
    expect(repeated.cash).toHaveLength(1);
    expect(repeated.cash[0].amount).toBe(4500);
  });
  it("não conclui antecipadamente e não cancela atendimento concluído", () => {
    s.appointments = [appointment()];
    expect(() =>
      applyCommand(s, { type: "status", id: "new-id", status: "completed" }),
    ).toThrow("Aguarde");
    s.appointments[0].status = "completed";
    expect(() =>
      applyCommand(s, { type: "status", id: "new-id", status: "cancelled" }),
    ).toThrow("finalizado");
  });
  it("cliente só cancela sua própria reserva e não lança caixa", () => {
    s.identity = demoIdentity("client");
    s.appointments = [appointment({ clientId: "other" })];
    expect(() =>
      applyCommand(s, { type: "status", id: "new-id", status: "cancelled" }),
    ).toThrow("não pode");
    s.appointments[0].clientId = "demo-client";
    expect(
      applyCommand(s, { type: "status", id: "new-id", status: "cancelled" })
        .appointments[0].status,
    ).toBe("cancelled");
    expect(() =>
      applyCommand(s, {
        type: "cash",
        value: {
          id: "c",
          shopId: s.shop.id,
          date: "2026-11-28",
          description: "Fake",
          amount: 100,
          kind: "income",
          appointmentId: null,
        },
      }),
    ).toThrow("proprietário");
  });
  it("não fecha um dia da semana com reservas futuras", () => {
    s.appointments = [appointment()];
    expect(() =>
      applyCommand(s, { type: "shop", value: { ...s.shop, days: [1] } }),
    ).toThrow("reservas");
  });
});
