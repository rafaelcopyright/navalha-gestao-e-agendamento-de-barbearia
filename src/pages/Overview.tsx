import { useState } from "react";
import type { Appointment, Snapshot } from "../types";
import { dateLabel, money, nowMinutes, time, today } from "../lib/domain";
import { businessSummary, customerHistory } from "../lib/insights";
import { Icon } from "../components/Icon";
import { Avatar, Empty } from "../components/ui";

export function Overview({
  snapshot: s,
  navigate,
  inspect,
}: {
  snapshot: Snapshot;
  navigate: (
    page: "agenda" | "finance" | "customers" | "team" | "settings",
    range?: { from: string; to: string },
  ) => void;
  inspect: (a: Appointment) => void;
}) {
  const [days, setDays] = useState(7);
  const data = businessSummary(s, days);
  const customers = customerHistory(s);
  const day = today(s.shop.timezone);
  const todays = s.appointments.filter(
    (a) => a.date === day && a.status !== "cancelled",
  );
  const next = todays
    .filter(
      (a) => a.status === "confirmed" && a.end > nowMinutes(s.shop.timezone),
    )
    .sort((a, b) => a.start - b.start)
    .slice(0, 4);
  const max = Math.max(...data.daily.map((d) => d.income), 1);
  const popular = s.services
    .map((service) => ({
      ...service,
      count: data.completed.filter((a) => a.serviceId === service.id).length,
    }))
    .filter((service) => service.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);
  const steps = [
    {
      label: "Equipe cadastrada",
      detail: `${s.barbers.filter((b) => b.active).length} profissionais ativos`,
      done: s.barbers.some((b) => b.active),
      page: "team" as const,
    },
    {
      label: "Serviços definidos",
      detail: `${s.services.filter((v) => v.active).length} serviços disponíveis`,
      done: s.services.some((v) => v.active),
      page: "settings" as const,
    },
    {
      label: "Primeiro agendamento",
      detail: "Sua operação começa pela agenda",
      done: s.appointments.length > 0,
      page: "agenda" as const,
    },
  ];
  return (
    <div className="overview-page">
      <div className="overview-intro">
        <div>
          <span className="eyebrow">SEU NEGÓCIO, EM PERSPECTIVA</span>
          <h2>Mais controle. Mais espaço para crescer.</h2>
          <p>Agenda, clientes e resultados no mesmo lugar.</p>
        </div>
        <div className="period-switch" aria-label="Período dos indicadores">
          {[7, 30].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              className={days === n ? "active" : ""}
              onClick={() => setDays(n)}
            >
              Últimos {n} dias
            </button>
          ))}
        </div>
      </div>
      <div className="business-metrics">
        {[
          {
            label: "Entradas no caixa",
            value: money(data.income),
            detail: `${dateLabel(data.from)} a ${dateLabel(data.to)}`,
            icon: "wallet",
            tone: "green",
          },
          {
            label: "Saldo do período",
            value: money(data.balance),
            detail: `${money(data.expense)} em despesas`,
            icon: "trend",
            tone: "",
          },
          {
            label: "Atendimentos realizados",
            value: String(data.completed.length).padStart(2, "0"),
            detail: "Serviços concluídos no período",
            icon: "scissors",
            tone: "",
          },
          {
            label: "Ticket médio",
            value: money(data.ticket),
            detail: "Valor médio dos serviços concluídos",
            icon: "users",
            tone: "",
          },
        ].map((item) => (
          <section className={`business-metric ${item.tone}`} key={item.label}>
            <div>
              <span>{item.label}</span>
              <Icon name={item.icon} size={19} />
            </div>
            <strong>{item.value}</strong>
            <p>{item.detail}</p>
          </section>
        ))}
      </div>
      <div className="overview-columns">
        <section className="panel revenue-panel">
          <div className="insight-heading">
            <div>
              <span className="eyebrow">RESULTADOS</span>
              <h2>O ritmo da sua barbearia</h2>
              <p>Entradas registradas no caixa, dia a dia.</p>
            </div>
            <button
              className="text-button"
              onClick={() =>
                navigate("finance", { from: data.from, to: data.to })
              }
            >
              Ver financeiro <Icon name="arrow" size={15} />
            </button>
          </div>
          <div
            className="revenue-chart"
            role="img"
            aria-label={`Entradas nos últimos ${days} dias: ${money(data.income)}. Detalhes diários abaixo.`}
          >
            <div className="chart-scale">
              <span>{money(max === 1 ? 0 : max)}</span>
              <span>{money(max === 1 ? 0 : Math.round(max / 2))}</span>
              <span>R$ 0</span>
            </div>
            <div className="chart-bars">
              {data.daily.map((d, index) => (
                <div className="chart-day" key={d.date}>
                  <div className="bar-track">
                    <div
                      className={`revenue-bar ${d.date === day ? "current" : ""}`}
                      style={{ height: `${(d.income / max) * 100}%` }}
                    />
                  </div>
                  <span>
                    {days === 7
                      ? dateLabel(d.date, { weekday: "short" }).replace(".", "")
                      : index % 5 === 0 || index === days - 1
                        ? d.date.slice(-2)
                        : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {!data.income && (
            <p className="chart-empty">
              Ao registrar entradas, você acompanha a evolução aqui.
            </p>
          )}
          <details className="chart-details">
            <summary>Consultar valores por dia</summary>
            <div>
              {data.daily.map((d) => (
                <p key={d.date}>
                  <span>{dateLabel(d.date)}</span>
                  <b>{money(d.income)}</b>
                </p>
              ))}
            </div>
          </details>
          <div className="chart-footnote">
            <span className="legend-dot sage" />
            Entradas de atendimentos e lançamentos manuais. Saldo considera as
            saídas.
          </div>
        </section>
        <section className="panel next-panel">
          <div className="insight-heading">
            <div>
              <span className="eyebrow">HOJE</span>
              <h2>Próximos atendimentos</h2>
            </div>
            <span className="count-pill">
              {todays.filter((a) => a.status === "confirmed").length}{" "}
              confirmados
            </span>
          </div>
          {next.length ? (
            next.map((a) => (
              <button
                className="next-appointment"
                key={a.id}
                onClick={() => inspect(a)}
              >
                <span className="next-time">
                  {time(a.start)}
                  <small>{time(a.end)}</small>
                </span>
                <Avatar
                  small
                  name={a.customer}
                  color={s.barbers.find((b) => b.id === a.barberId)?.color}
                />
                <span className="row-info">
                  <b>{a.customer}</b>
                  <small>
                    {s.services.find((v) => v.id === a.serviceId)?.name}
                  </small>
                  <small>
                    {s.barbers.find((b) => b.id === a.barberId)?.name}
                  </small>
                </span>
                <Icon name="chevron" size={15} />
              </button>
            ))
          ) : (
            <Empty
              title="Tudo em dia por aqui"
              description="Não há mais atendimentos futuros para hoje."
            />
          )}
          <button className="button full" onClick={() => navigate("agenda")}>
            Abrir agenda completa <Icon name="arrow" size={16} />
          </button>
        </section>
      </div>
      <div className="overview-bottom">
        <section className="panel">
          <div className="insight-heading">
            <div>
              <span className="eyebrow">PREFERÊNCIAS DOS CLIENTES</span>
              <h2>Serviços mais realizados</h2>
            </div>
            <Icon name="scissors" />
          </div>
          {popular.length ? (
            popular.map((v, i) => (
              <div className="service-ranking" key={v.id}>
                <span className="rank-number">0{i + 1}</span>
                <span className="row-info">
                  <b>{v.name}</b>
                  <span className="ranking-track">
                    <i
                      style={{
                        width: `${(v.count / data.completed.length) * 100}%`,
                      }}
                    />
                  </span>
                </span>
                <strong>
                  {v.count}
                  <small>atendimentos</small>
                </strong>
              </div>
            ))
          ) : (
            <Empty
              title="Descubra seus favoritos"
              description="Os serviços ganham destaque conforme os atendimentos são concluídos."
            />
          )}
        </section>
        <section className="relationship-panel">
          <span className="eyebrow">RELACIONAMENTO QUE CONTINUA</span>
          <Icon name="users" size={26} />
          <h2>O próximo retorno começa com atenção.</h2>
          <p>
            <strong>{customers.length}</strong> clientes no histórico.{" "}
            <strong>{customers.filter((c) => c.needsReturn).length}</strong> sem
            reserva futura e há pelo menos 21 dias sem atendimento concluído.
          </p>
          <button className="button" onClick={() => navigate("customers")}>
            Conhecer meus clientes <Icon name="arrow" size={16} />
          </button>
          <small>Indicadores baseados nos atendimentos registrados.</small>
        </section>
      </div>
      {!steps.every((step) => step.done) && (
        <section className="panel setup-panel">
          <div>
            <span className="eyebrow">PRIMEIROS PASSOS</span>
            <h2>Prepare sua barbearia para receber os clientes</h2>
          </div>
          <div>
            {steps.map((step) => (
              <button key={step.label} onClick={() => navigate(step.page)}>
                <span className={`setup-check ${step.done ? "done" : ""}`}>
                  <Icon name={step.done ? "check" : "arrow"} size={16} />
                </span>
                <span>
                  <b>{step.label}</b>
                  <small>{step.detail}</small>
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
