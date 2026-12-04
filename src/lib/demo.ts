import type { Identity, Snapshot } from "../types";
import { addDays, dayDate, nowMinutes, today } from "./domain";

export const demoIdentity = (role: Identity["role"]): Identity => ({
  role,
  userId: `demo-${role}`,
  barberId: role === "barber" ? "b1" : null,
  name: role === "owner" ? "Rafael" : role === "barber" ? "Lucas" : "Visitante",
});
export function createDemo(): Snapshot {
  const date = today();
  const shopId = "demo-navalha";
  const s: Snapshot = {
    shop: {
      id: shopId,
      slug: "studio-navalha",
      name: "Studio Navalha",
      phone: "(11) 99999-2026",
      address: "Rua dos Pinheiros, 870 · São Paulo",
      open: 540,
      close: 1140,
      days: [1, 2, 3, 4, 5, 6],
      timezone: "America/Sao_Paulo",
    },
    barbers: [
      { id: "b1", shopId, name: "Lucas Almeida", color: "sage", active: true },
      { id: "b2", shopId, name: "Pedro Santos", color: "blue", active: true },
      { id: "b3", shopId, name: "Gabriel Costa", color: "amber", active: true },
    ],
    services: [
      {
        id: "s1",
        shopId,
        name: "Corte de cabelo",
        duration: 30,
        price: 4500,
        active: true,
      },
      {
        id: "s2",
        shopId,
        name: "Barba & acabamento",
        duration: 30,
        price: 3500,
        active: true,
      },
      {
        id: "s3",
        shopId,
        name: "Corte + barba",
        duration: 60,
        price: 7500,
        active: true,
      },
      {
        id: "s4",
        shopId,
        name: "Corte + sobrancelha",
        duration: 45,
        price: 5500,
        active: true,
      },
    ],
    appointments: [],
    availability: [],
    cash: [],
    identity: demoIdentity("owner"),
    updatedAt: new Date().toISOString(),
  };
  const names = [
    "André Oliveira",
    "Bruno Martins",
    "Matheus Silva",
    "Felipe Rocha",
    "Ricardo Lima",
    "Daniel Souza",
    "Gustavo Alves",
    "Thiago Ribeiro",
    "João Pereira",
    "Rafael Mendes",
    "Caio Ferreira",
    "Henrique Costa",
    "Vinícius Lima",
    "Eduardo Alves",
    "Diego Carvalho",
    "Leonardo Ramos",
    "Marcelo Dias",
    "Alexandre Santos",
    "Rodrigo Nunes",
    "Fábio Moreira",
    "Luiz Teixeira",
    "Samuel Rocha",
    "Renato Melo",
    "Otávio Castro",
    "Igor Barros",
    "César Ribeiro",
    "Vitor Gomes",
    "Alan Cardoso",
    "Leandro Freitas",
    "Paulo Azevedo",
    "Davi Martins",
    "Lucas Vieira",
    "Miguel Reis",
    "Anderson Lopes",
    "Sérgio Andrade",
    "Wesley Batista",
  ];
  for (let offset = -35; offset <= 5; offset++) {
    const d = addDays(date, offset);
    if (!s.shop.days.includes(dayDate(d).getDay())) continue;
    const schedule = [
      [570, 660, 810, 930],
      [540, 645, 840, 990],
      [600, 705, 870, 1020],
    ];
    s.barbers.forEach((barber, bi) =>
      schedule[bi].forEach((start, ai) => {
        if (offset < 0 && (Math.abs(offset) + bi + ai) % 4 === 0) return;
        const service = s.services[(bi + ai) % s.services.length];
        const completed =
          offset < 0 ||
          (offset === 0 &&
            start + service.duration < nowMinutes(s.shop.timezone));
        const id = `seed-${offset}-${bi}-${ai}`;
        const nameIndex = (bi * 4 + ai + Math.abs(offset) * 7) % names.length;
        if (nameIndex === 8 && offset > -24) return;
        s.appointments.push({
          id,
          shopId,
          barberId: barber.id,
          serviceId: service.id,
          clientId: nameIndex === 0 ? "demo-client" : null,
          customer: names[nameIndex],
          phone: `1199999${String(nameIndex + 1000).padStart(4, "0")}`,
          date: d,
          start,
          end: start + service.duration,
          price: service.price,
          status: completed ? "completed" : "confirmed",
          note: "",
        });
        if (completed)
          s.cash.push({
            id,
            shopId,
            date: d,
            description: `${names[nameIndex]} · ${service.name}`,
            amount: service.price,
            kind: "income",
            appointmentId: id,
          });
      }),
    );
  }
  for (const offset of [-28, -21, -14, -7, -1]) {
    s.cash.push({
      id: `expense-${offset}`,
      shopId,
      date: addDays(date, offset),
      description:
        offset === -1 ? "Produtos e materiais" : "Despesas da operação",
      amount: offset === -1 ? 18500 : 12000,
      kind: "expense",
      appointmentId: null,
    });
  }
  return s;
}
