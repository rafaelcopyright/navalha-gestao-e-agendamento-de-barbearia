import { useMemo, useState } from "react";
import type { Appointment, Snapshot } from "../types";
import {
  addDays,
  canManage,
  dateLabel,
  dayDate,
  hours,
  money,
  time,
  today,
} from "../lib/domain";
import { Avatar, Badge, Empty } from "../components/ui";
import { Icon } from "../components/Icon";

export function Agenda({
  snapshot: s,
  date,
  setDate,
  book,
  inspect,
}: {
  snapshot: Snapshot;
  date: string;
  setDate: (d: string) => void;
  book: (barberId?: string) => void;
  inspect: (a: Appointment) => void;
}) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"timeline" | "list">("timeline");
  const isBarber = s.identity.role === "barber";
  const barbers = s.barbers.filter(
    (b) =>
      b.active &&
      (!isBarber || b.id === s.identity.barberId) &&
      (filter === "all" || b.id === filter),
  );
  const appointments = s.appointments
    .filter(
      (a) =>
        a.date === date &&
        (!isBarber || a.barberId === s.identity.barberId) &&
        (filter === "all" || a.barberId === filter) &&
        a.customer.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
    )
    .sort((a, b) => a.start - b.start);
  const active = appointments.filter((a) => a.status !== "cancelled");
  const completed = active.filter((a) => a.status === "completed");
  const availableMinutes = barbers.reduce((sum, b) => {
    const h = hours(s, b.id, date);
    return (
      sum +
      (h.closed
        ? 0
        : Math.max(
            0,
            h.end - h.start - ((h.breakEnd || 0) - (h.breakStart || 0)),
          ))
    );
  }, 0);
  const occupancy = availableMinutes
    ? Math.round(
        (active.reduce((sum, a) => sum + a.end - a.start, 0) /
          availableMinutes) *
          100,
      )
    : 0;
  const week = useMemo(() => {
    const weekday = dayDate(date).getDay();
    const monday = addDays(date, -(weekday === 0 ? 6 : weekday - 1));
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [date]);
  const ticks = Array.from(
    { length: Math.ceil((s.shop.close - s.shop.open) / 60) + 1 },
    (_, i) => s.shop.open + i * 60,
  );
  const next = active.filter((a) => a.status === "confirmed").slice(0, 3);
  return (
    <>
      <div className="stats-grid">
        <Stat
          label="Agendamentos"
          value={String(active.length).padStart(2, "0")}
          icon="calendar"
          detail={`${active.filter((a) => a.status === "confirmed").length} confirmados para o dia`}
        />
        <Stat
          label="Atendimentos concluídos"
          value={String(completed.length).padStart(2, "0")}
          icon="check"
          detail={
            active.length
              ? `${Math.round((completed.length / active.length) * 100)}% dos agendamentos`
              : "Seu dia está começando"
          }
        />
        <Stat
          label="Ocupação da agenda"
          value={`${occupancy}%`}
          icon="clock"
          detail={`${barbers.length} profissionais na agenda`}
        />
        {s.identity.role === "owner" ? (
          <Stat
            label="Receita prevista"
            value={money(active.reduce((sum, a) => sum + a.price, 0))}
            icon="wallet"
            detail="Valor dos atendimentos do dia"
            accent
          />
        ) : (
          <Stat
            label="Tempo reservado"
            value={`${Math.round((active.reduce((sum, a) => sum + a.end - a.start, 0) / 60) * 10) / 10}h`}
            icon="scissors"
            detail="Sua agenda, no seu ritmo"
          />
        )}
      </div>
      <div className="agenda-layout">
        <section
          className="panel calendar-panel"
          aria-label="Agenda de atendimentos"
        >
          <div className="calendar-toolbar">
            <div className="date-controls">
              <button
                className="icon-button"
                aria-label="Dia anterior"
                onClick={() => setDate(addDays(date, -1))}
              >
                <Icon
                  name="chevron"
                  style={{ transform: "rotate(180deg)" }}
                  size={17}
                />
              </button>
              <h2>{dateLabel(date, { month: "long", year: "numeric" })}</h2>
              <button
                className="icon-button"
                aria-label="Próximo dia"
                onClick={() => setDate(addDays(date, 1))}
              >
                <Icon name="chevron" size={17} />
              </button>
              <button
                className="button small-button"
                onClick={() => setDate(today(s.shop.timezone))}
              >
                Hoje
              </button>
            </div>
            <div className="view-toggle">
              <button
                aria-label="Visualização em agenda"
                aria-pressed={view === "timeline"}
                className={view === "timeline" ? "active" : ""}
                onClick={() => setView("timeline")}
              >
                <Icon name="grid" size={17} />
              </button>
              <button
                aria-label="Visualização em lista"
                aria-pressed={view === "list"}
                className={view === "list" ? "active" : ""}
                onClick={() => setView("list")}
              >
                <Icon name="list" size={17} />
              </button>
            </div>
          </div>
          <div className="week-strip">
            {week.map((d) => (
              <button
                key={d}
                aria-pressed={d === date}
                className={`day ${d === date ? "selected" : ""} ${d === today(s.shop.timezone) ? "today" : ""}`}
                onClick={() => setDate(d)}
              >
                <span>
                  {dateLabel(d, { weekday: "short" }).replace(".", "")}
                </span>
                <b>{dayDate(d).getDate()}</b>
                <i />
              </button>
            ))}
          </div>
          <div className="agenda-filters">
            <div className="search-input">
              <Icon name="search" size={17} />
              <input
                aria-label="Buscar cliente na agenda"
                placeholder="Buscar cliente…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              aria-label="Filtrar por profissional"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              disabled={isBarber}
            >
              <option value="all">
                {isBarber ? "Minha agenda" : "Todos os profissionais"}
              </option>
              {s.barbers
                .filter((b) => b.active)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
            <input
              className="date-jump"
              type="date"
              aria-label="Ir para uma data"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </div>
          <div
            className={
              view === "timeline" && !search ? "desktop-timeline" : "hidden"
            }
          >
            <div
              className="timeline-head"
              style={{
                gridTemplateColumns: `58px repeat(${barbers.length || 1}, minmax(0, 1fr))`,
              }}
            >
              <div />
              {barbers.map((b) => (
                <div className="barber-heading" key={b.id}>
                  <Avatar small name={b.name} color={b.color} />
                  <div>
                    <b>{b.name.split(" ")[0]}</b>
                    <small>
                      {active.filter((a) => a.barberId === b.id).length}{" "}
                      agendamentos
                    </small>
                  </div>
                </div>
              ))}
            </div>
            <div className="timeline-scroll">
              <div
                className="timeline"
                style={{
                  gridTemplateColumns: `58px repeat(${barbers.length || 1}, minmax(0, 1fr))`,
                  height: (s.shop.close - s.shop.open) * 1.75 + 20,
                }}
              >
                <div className="time-axis">
                  {ticks.map((t) => (
                    <span key={t} style={{ top: (t - s.shop.open) * 1.75 }}>
                      {time(t)}
                    </span>
                  ))}
                </div>
                {barbers.map((b) => {
                  const h = hours(s, b.id, date);
                  return (
                    <div className="timeline-column" key={b.id}>
                      {ticks.map((t) => (
                        <div
                          className="hour-line"
                          key={t}
                          style={{ top: (t - s.shop.open) * 1.75 }}
                        />
                      ))}
                      {h.closed && (
                        <div className="closed-column">Sem expediente</div>
                      )}
                      {h.breakStart !== null && h.breakEnd !== null && (
                        <div
                          className="break-block"
                          style={{
                            top: (h.breakStart - s.shop.open) * 1.75,
                            height: (h.breakEnd - h.breakStart) * 1.75,
                          }}
                        >
                          Pausa
                        </div>
                      )}
                      {active
                        .filter((a) => a.barberId === b.id)
                        .map((a) => (
                          <button
                            key={a.id}
                            className={`appointment-block ${b.color} ${a.status}`}
                            style={{
                              top: (a.start - s.shop.open) * 1.75,
                              height: (a.end - a.start) * 1.75 - 4,
                            }}
                            onClick={() => inspect(a)}
                          >
                            <span className="block-time">
                              {time(a.start)} – {time(a.end)}
                              {a.status === "completed" && (
                                <Icon name="check" size={12} />
                              )}
                            </span>
                            <strong>{a.customer}</strong>
                            <span className="block-service">
                              {
                                s.services.find((v) => v.id === a.serviceId)
                                  ?.name
                              }
                            </span>
                          </button>
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div
            className={
              view === "list" || search
                ? "appointment-list"
                : "appointment-list mobile-list"
            }
          >
            {appointments.length ? (
              appointments.map((a) => (
                <button
                  key={a.id}
                  className="appointment-row"
                  onClick={() => inspect(a)}
                >
                  <span className="row-time">
                    {time(a.start)}
                    <small>{time(a.end)}</small>
                  </span>
                  <Avatar
                    name={a.customer}
                    color={s.barbers.find((b) => b.id === a.barberId)?.color}
                  />
                  <span className="row-info">
                    <b>{a.customer}</b>
                    <span>
                      {s.services.find((x) => x.id === a.serviceId)?.name}
                    </span>
                    <small>
                      {s.barbers.find((b) => b.id === a.barberId)?.name}
                    </small>
                  </span>
                  <Badge status={a.status} />
                  <Icon name="chevron" size={16} />
                </button>
              ))
            ) : (
              <Empty
                title="Agenda livre por aqui"
                description={
                  search
                    ? "Nenhum cliente encontrado. Tente outro nome."
                    : "Comece reservando o primeiro horário do dia."
                }
              >
                <button className="button" onClick={() => book()}>
                  Novo agendamento
                </button>
              </Empty>
            )}
          </div>
          <footer className="calendar-footer">
            <span>
              <i className="legend-dot sage" /> Confirmado
            </span>
            <span>
              <i className="legend-dot completed" /> Concluído
            </span>
            <span className="footer-zone">Horário de Brasília</span>
          </footer>
        </section>
        <aside className="agenda-aside">
          <section className="panel day-summary">
            <div className="section-top">
              <h2>Resumo do dia</h2>
              <Icon name="trend" size={18} />
            </div>
            <p className="eyebrow">
              {dateLabel(date, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
            <div className="progress-label">
              <span>Atendimentos realizados</span>
              <b>
                {completed.length}/{active.length}
              </b>
            </div>
            <div className="progress-track">
              <div
                style={{
                  width: `${active.length ? (completed.length / active.length) * 100 : 0}%`,
                }}
              />
            </div>
            <div className="summary-count">
              <span>
                <i className="legend-dot sage" />
                Confirmados
              </span>
              <b>{active.length - completed.length}</b>
            </div>
            <div className="summary-count">
              <span>
                <i className="legend-dot completed" />
                Concluídos
              </span>
              <b>{completed.length}</b>
            </div>
            <div className="summary-count">
              <span>
                <i className="legend-dot cancelled" />
                Cancelados
              </span>
              <b>
                {appointments.filter((a) => a.status === "cancelled").length}
              </b>
            </div>
          </section>
          <section className="panel upcoming">
            <div className="section-top">
              <h2>Na agenda</h2>
              <Icon name="clock" size={18} />
            </div>
            {next.length ? (
              next.map((a) => (
                <button
                  className="upcoming-item"
                  key={a.id}
                  onClick={() => inspect(a)}
                >
                  <span className="upcoming-time">{time(a.start)}</span>
                  <span>
                    <b>{a.customer}</b>
                    <small>
                      {s.services.find((v) => v.id === a.serviceId)?.name}
                    </small>
                    <small>
                      {
                        s.barbers
                          .find((b) => b.id === a.barberId)
                          ?.name.split(" ")[0]
                      }
                    </small>
                  </span>
                  <Icon name="chevron" size={15} />
                </button>
              ))
            ) : (
              <p className="muted text-sm py-5">Nenhum atendimento pendente.</p>
            )}
          </section>
          <div className="quiet-note">
            <span className="note-icon">
              <Icon name="scissors" size={23} />
            </span>
            <h3>
              Mais tempo para o que
              <br />
              você faz de melhor.
            </h3>
            <p>
              A agenda cuida da organização.
              <br />
              Você cuida do próximo corte.
            </p>
            <div className="note-line" />
          </div>
        </aside>
      </div>
    </>
  );
}
function Stat({
  label,
  value,
  icon,
  detail,
  accent = false,
}: {
  label: string;
  value: string;
  icon: string;
  detail: string;
  accent?: boolean;
}) {
  return (
    <section className={`stat ${accent ? "accent" : ""}`}>
      <div className="stat-label">
        <span>{label}</span>
        <Icon name={icon} size={18} />
      </div>
      <strong>{value}</strong>
      <p>{detail}</p>
    </section>
  );
}

export function ClientAgenda({
  snapshot: s,
  book,
  inspect,
}: {
  snapshot: Snapshot;
  book: () => void;
  inspect: (a: Appointment) => void;
}) {
  const mine = s.appointments
    .filter(
      (a) =>
        a.clientId === s.identity.userId && a.customer !== "Horário ocupado",
    )
    .sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`));
  return (
    <div className="client-layout">
      <section className="client-welcome panel">
        <span className="eyebrow">
          BEM-VINDO À {s.shop.name.toLocaleUpperCase()}
        </span>
        <h2>
          Seu próximo corte.
          <br />
          No seu melhor horário.
        </h2>
        <p>
          Escolha o serviço, seu profissional favorito e o horário. A gente
          cuida do resto.
        </p>
        <button className="button primary" onClick={book}>
          Agendar meu horário <Icon name="arrow" size={18} />
        </button>
        <div className="shop-info">
          <Icon name="clock" size={16} />
          <span>
            {time(s.shop.open)} às {time(s.shop.close)} ·{" "}
            {s.shop.days
              .map((d) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d])
              .join(", ")}
          </span>
        </div>
        <p className="muted text-sm">{s.shop.address}</p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Meus agendamentos</h2>
        </div>
        {mine.length ? (
          mine.map((a) => (
            <button
              className="appointment-row"
              key={a.id}
              onClick={() => inspect(a)}
            >
              <div className="client-date">
                <b>{dayDate(a.date).getDate()}</b>
                <span>{dateLabel(a.date, { month: "short" })}</span>
              </div>
              <span className="row-info">
                <b>{s.services.find((v) => v.id === a.serviceId)?.name}</b>
                <span>
                  {dateLabel(a.date)} · {time(a.start)}
                </span>
                <small>
                  {s.barbers.find((b) => b.id === a.barberId)?.name}
                </small>
              </span>
              <Badge status={a.status} />
            </button>
          ))
        ) : (
          <Empty
            title="Seu próximo horário começa aqui"
            description="Os agendamentos que você fizer aparecerão nesta lista."
          />
        )}
      </section>
    </div>
  );
}
