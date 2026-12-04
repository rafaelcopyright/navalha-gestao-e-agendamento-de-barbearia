import type {
  Appointment,
  Availability,
  Command,
  Identity,
  Shop,
  Snapshot,
} from "../types";

export const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    cents / 100,
  );
export const time = (minutes: number) =>
  Number.isFinite(minutes)
    ? `${Math.floor(minutes / 60)
        .toString()
        .padStart(2, "0")}:${(minutes % 60).toString().padStart(2, "0")}`
    : "";
export const minutes = (value: string) =>
  /^\d{2}:\d{2}$/.test(value)
    ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
    : NaN;
export const today = (timezone = "America/Sao_Paulo") =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const dayDate = (date: string) => new Date(`${date}T12:00:00`);
export const addDays = (date: string, amount: number) => {
  const d = dayDate(date);
  d.setDate(d.getDate() + amount);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const dateLabel = (
  date: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" },
) =>
  Number.isNaN(dayDate(date).valueOf())
    ? "Escolha uma data"
    : dayDate(date).toLocaleDateString("pt-BR", options);
export const nowMinutes = (timezone: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  return minutes(parts);
};
export const overlaps = (
  a: { start: number; end: number },
  b: { start: number; end: number },
) => a.start < b.end && b.start < a.end;
export const canManage = (identity: Identity, barberId: string) =>
  identity.role === "owner" ||
  (identity.role === "barber" && identity.barberId === barberId);
export function hours(
  s: Snapshot,
  barberId: string,
  date: string,
): Availability {
  return (
    s.availability.find((a) => a.barberId === barberId && a.date === date) ?? {
      id: "",
      shopId: s.shop.id,
      barberId,
      date,
      start: s.shop.open,
      end: s.shop.close,
      closed: !s.shop.days.includes(dayDate(date).getDay()),
      breakStart: null,
      breakEnd: null,
    }
  );
}
export function checkRange(start: number, end: number) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    end <= start
  )
    throw new Error("O horário de término precisa ser depois do início.");
}
export function validateAppointment(s: Snapshot, a: Appointment) {
  const service = s.services.find((x) => x.id === a.serviceId && x.active);
  if (
    a.shopId !== s.shop.id ||
    !s.barbers.some((b) => b.id === a.barberId && b.active) ||
    !service
  )
    throw new Error("Escolha um profissional e um serviço disponíveis.");
  checkRange(a.start, a.end);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(a.date) ||
    Number.isNaN(dayDate(a.date).valueOf())
  )
    throw new Error("Escolha uma data válida.");
  if (
    a.date < today(s.shop.timezone) ||
    (a.date === today(s.shop.timezone) &&
      a.start <= nowMinutes(s.shop.timezone))
  )
    throw new Error("Este horário já passou. Escolha um horário futuro.");
  if (a.date > addDays(today(s.shop.timezone), 365))
    throw new Error("Escolha uma data dentro dos próximos 12 meses.");
  if (a.end - a.start !== service.duration || a.start % 15 !== 0)
    throw new Error(
      "O horário precisa respeitar a duração do serviço e intervalos de 15 minutos.",
    );
  if (
    a.customer.trim().length < 2 ||
    a.customer.length > 100 ||
    !/^\d{10,13}$/.test(a.phone.replace(/\D/g, ""))
  )
    throw new Error("Informe seu nome e um telefone válido com DDD.");
  if (s.identity.role === "barber" && !canManage(s.identity, a.barberId))
    throw new Error("Você só pode alterar sua própria agenda.");
  const h = hours(s, a.barberId, a.date);
  if (
    h.closed ||
    !s.shop.days.includes(dayDate(a.date).getDay()) ||
    a.start < Math.max(h.start, s.shop.open) ||
    a.end > Math.min(h.end, s.shop.close)
  )
    throw new Error(
      "Este horário está fora do expediente. Escolha um horário disponível.",
    );
  if (
    h.breakStart !== null &&
    h.breakEnd !== null &&
    overlaps(a, { start: h.breakStart, end: h.breakEnd })
  )
    throw new Error("O profissional estará em uma pausa neste horário.");
  if (
    s.appointments.some(
      (x) =>
        x.id !== a.id &&
        x.barberId === a.barberId &&
        x.date === a.date &&
        x.status !== "cancelled" &&
        overlaps(x, a),
    )
  )
    throw new Error(
      "Este horário acabou de ser ocupado. Escolha outro horário.",
    );
}
export function slots(
  s: Snapshot,
  barberId: string,
  serviceId: string,
  date: string,
) {
  const service = s.services.find((x) => x.id === serviceId);
  const h = hours(s, barberId, date);
  if (
    !service ||
    h.closed ||
    !s.shop.days.includes(dayDate(date).getDay()) ||
    date > addDays(today(s.shop.timezone), 365)
  )
    return [];
  const result: number[] = [];
  for (
    let start = Math.ceil(Math.max(h.start, s.shop.open) / 15) * 15;
    start + service.duration <= Math.min(h.end, s.shop.close);
    start += 15
  ) {
    const a = { start, end: start + service.duration };
    if (
      date < today(s.shop.timezone) ||
      (date === today(s.shop.timezone) && start <= nowMinutes(s.shop.timezone))
    )
      continue;
    if (
      h.breakStart !== null &&
      h.breakEnd !== null &&
      overlaps(a, { start: h.breakStart, end: h.breakEnd })
    )
      continue;
    if (
      !s.appointments.some(
        (x) =>
          x.barberId === barberId &&
          x.date === date &&
          x.status !== "cancelled" &&
          overlaps(x, a),
      )
    )
      result.push(start);
  }
  return result;
}
export function validateAvailability(s: Snapshot, value: Availability) {
  if (!canManage(s.identity, value.barberId) || value.shopId !== s.shop.id)
    throw new Error("Você só pode alterar sua própria agenda.");
  checkRange(value.start, value.end);
  if (value.start < s.shop.open || value.end > s.shop.close)
    throw new Error(
      `Use um horário entre ${time(s.shop.open)} e ${time(s.shop.close)}, dentro do expediente.`,
    );
  if ((value.breakStart === null) !== (value.breakEnd === null))
    throw new Error("Informe o início e o fim da pausa.");
  if (value.breakStart !== null && value.breakEnd !== null) {
    checkRange(value.breakStart, value.breakEnd);
    if (value.breakStart < value.start || value.breakEnd > value.end)
      throw new Error("A pausa precisa ficar dentro do horário de trabalho.");
  }
  if (
    s.appointments.some(
      (a) =>
        a.barberId === value.barberId &&
        a.date === value.date &&
        a.status !== "cancelled" &&
        (value.closed ||
          a.start < value.start ||
          a.end > value.end ||
          (value.breakStart !== null &&
            value.breakEnd !== null &&
            overlaps(a, { start: value.breakStart, end: value.breakEnd }))),
    )
  )
    throw new Error(
      "Já existem agendamentos nesse período. Reagende ou cancele esses atendimentos antes de alterar a disponibilidade.",
    );
}
export function validateShop(s: Snapshot, shop: Shop) {
  checkRange(shop.open, shop.close);
  if (shop.name.trim().length < 2 || !shop.days.length)
    throw new Error("Informe o nome e pelo menos um dia de funcionamento.");
  if (
    s.appointments.some(
      (a) =>
        a.date >= today(s.shop.timezone) &&
        a.status === "confirmed" &&
        (!shop.days.includes(dayDate(a.date).getDay()) ||
          a.start < shop.open ||
          a.end > shop.close),
    )
  )
    throw new Error(
      "Existem reservas fora do novo expediente. Reagende ou cancele esses horários primeiro.",
    );
}
export function applyCommand(s: Snapshot, command: Command): Snapshot {
  const result = structuredClone(s);
  if (!s.identity.userId) throw new Error("Entre na sua conta para continuar.");
  if (
    ["shop", "service", "cash", "barber"].includes(command.type) &&
    s.identity.role !== "owner"
  )
    throw new Error("Esta ação está disponível apenas para o proprietário.");
  switch (command.type) {
    case "reschedule": {
      const existing = s.appointments.find(
        (x) => x.id === command.appointment.id,
      );
      if (
        !existing ||
        (!canManage(s.identity, existing.barberId) &&
          existing.clientId !== s.identity.userId)
      )
        throw new Error("Você não pode alterar este agendamento.");
      if (existing.status !== "confirmed")
        throw new Error("Este agendamento já foi finalizado.");
      validateAppointment(s, command.appointment);
      const service = s.services.find(
        (x) => x.id === command.appointment.serviceId,
      )!;
      result.appointments = result.appointments.map((a) =>
        a.id === existing.id
          ? {
              ...command.appointment,
              price: service.price,
              clientId: existing.clientId,
              status: "confirmed",
            }
          : a,
      );
      break;
    }
    case "book": {
      const existing = s.appointments.find(
        (x) => x.id === command.appointment.id,
      );
      if (existing) return result;
      validateAppointment(s, command.appointment);
      const service = s.services.find(
        (x) => x.id === command.appointment.serviceId,
      )!;
      result.appointments.push({
        ...command.appointment,
        price: service.price,
        status: "confirmed",
        clientId: s.identity.role === "client" ? s.identity.userId : null,
      });
      break;
    }
    case "status": {
      const a = result.appointments.find((x) => x.id === command.id);
      if (
        !a ||
        (!canManage(s.identity, a.barberId) &&
          !(command.status === "cancelled" && a.clientId === s.identity.userId))
      )
        throw new Error("Você não pode alterar este agendamento.");
      if (a.status === command.status) break;
      if (a.status !== "confirmed")
        throw new Error("Este agendamento já foi finalizado.");
      if (
        command.status === "completed" &&
        (a.date > today(s.shop.timezone) ||
          (a.date === today(s.shop.timezone) &&
            a.start > nowMinutes(s.shop.timezone)))
      )
        throw new Error("Aguarde o horário do atendimento para concluir.");
      a.status = command.status;
      if (
        a.status === "completed" &&
        !result.cash.some((c) => c.appointmentId === a.id)
      )
        result.cash.push({
          id: a.id,
          shopId: s.shop.id,
          date: today(s.shop.timezone),
          description: `${a.customer} · ${s.services.find((x) => x.id === a.serviceId)?.name}`,
          amount: a.price,
          kind: "income",
          appointmentId: a.id,
        });
      break;
    }
    case "availability":
      validateAvailability(s, command.value);
      result.availability = [
        ...result.availability.filter(
          (x) =>
            !(
              x.date === command.value.date &&
              x.barberId === command.value.barberId
            ),
        ),
        command.value,
      ];
      break;
    case "shop":
      validateShop(s, command.value);
      result.shop = {
        ...command.value,
        id: s.shop.id,
        slug: s.shop.slug,
        timezone: s.shop.timezone,
      };
      break;
    case "service": {
      const v = command.value;
      if (
        !v.name.trim() ||
        !Number.isInteger(v.duration) ||
        v.duration < 15 ||
        v.duration > 240 ||
        v.duration % 15 ||
        !Number.isInteger(v.price) ||
        v.price < 0
      )
        throw new Error(
          "Informe nome, duração em múltiplos de 15 minutos e valor válido.",
        );
      result.services = [
        ...result.services.filter((x) => x.id !== v.id),
        { ...v, shopId: s.shop.id },
      ];
      break;
    }
    case "barber": {
      if (
        command.value.name.trim().length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(command.email)
      )
        throw new Error("Informe o nome e um e-mail válido do profissional.");
      result.barbers = [
        ...result.barbers.filter((x) => x.id !== command.value.id),
        { ...command.value, shopId: s.shop.id },
      ];
      break;
    }
    case "cash": {
      if (
        !command.value.description.trim() ||
        !Number.isInteger(command.value.amount) ||
        command.value.amount <= 0
      )
        throw new Error("Informe uma descrição e um valor maior que zero.");
      if (!result.cash.some((x) => x.id === command.value.id))
        result.cash.push({
          ...command.value,
          shopId: s.shop.id,
          appointmentId: null,
        });
      break;
    }
  }
  result.updatedAt = new Date().toISOString();
  return result;
}
