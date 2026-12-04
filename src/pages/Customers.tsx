import { useState } from "react";
import type { Appointment, Snapshot } from "../types";
import { customerHistory } from "../lib/insights";
import { dateLabel, money, time } from "../lib/domain";
import { Avatar, Badge, Empty, Modal } from "../components/ui";
import { Icon } from "../components/Icon";

export function Customers({
  snapshot: s,
  inspect,
}: {
  snapshot: Snapshot;
  inspect: (a: Appointment) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const customers = customerHistory(s);
  const query = search.trim().toLocaleLowerCase();
  const phoneQuery = query.replace(/\D/g, "");
  const visible = customers.filter(
    (c) =>
      (filter !== "return" || c.needsReturn) &&
      (`${c.name} ${c.phone}`.toLocaleLowerCase().includes(query) ||
        (phoneQuery.length >= 3 &&
          /^[\d\s()+-]+$/.test(query) &&
          c.phone.replace(/\D/g, "").includes(phoneQuery))),
  );
  const customer = customers.find((c) => c.id === selected);
  return (
    <>
      <div className="customer-summary">
        <div>
          <span className="eyebrow">CADA CLIENTE TEM UMA HISTÓRIA</span>
          <h2>Conheça quem volta. Cuide de quem ainda pode voltar.</h2>
          <p>Histórico dos agendamentos, reunido pelo telefone de contato.</p>
        </div>
        <div className="customer-totals">
          <span>
            <b>{customers.length}</b>no histórico
          </span>
          <span>
            <b>{customers.filter((c) => c.visits > 1).length}</b>com mais de uma
            visita
          </span>
        </div>
      </div>
      <section className="panel customer-panel">
        <div className="customer-toolbar">
          <div className="search-input">
            <Icon name="search" size={18} />
            <input
              aria-label="Buscar cliente por nome ou telefone"
              placeholder="Buscar por nome ou telefone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="period-switch">
            <button
              className={filter === "all" ? "active" : ""}
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
            >
              Todos os clientes
            </button>
            <button
              className={filter === "return" ? "active" : ""}
              aria-pressed={filter === "return"}
              onClick={() => setFilter("return")}
            >
              Para acompanhar{" "}
              <span>{customers.filter((c) => c.needsReturn).length}</span>
            </button>
          </div>
        </div>
        {filter === "return" && (
          <p className="customer-filter-note">
            Último atendimento concluído há pelo menos 21 dias e nenhuma reserva
            futura. Um ponto de partida para acompanhar o retorno.
          </p>
        )}
        <div className="customer-table-head">
          <span>Cliente</span>
          <span>Última visita</span>
          <span>Visitas concluídas</span>
          <span>Total em serviços</span>
          <span />
        </div>
        {visible.map((c) => (
          <button
            className="customer-row"
            key={c.id}
            onClick={() => setSelected(c.id)}
          >
            <span className="customer-person">
              <Avatar name={c.name} small />
              <span>
                <b>{c.name}</b>
                <small>{c.phone || "Telefone não informado"}</small>
              </span>
            </span>
            <span className="customer-last">
              <small>Última visita</small>
              {c.lastVisit ? dateLabel(c.lastVisit) : "Ainda não atendido"}
              {c.upcoming && <em>Retorno agendado</em>}
            </span>
            <span className="customer-visits">
              <small>Visitas</small>
              <b>{c.visits}</b>
            </span>
            <strong className="customer-spent">{money(c.spent)}</strong>
            <Icon name="chevron" size={17} />
          </button>
        ))}
        {!visible.length && (
          <Empty
            title={
              search || filter !== "all"
                ? "Nenhum cliente neste filtro"
                : "Sua clientela começa na agenda"
            }
            description={
              search || filter !== "all"
                ? "Tente outro nome, telefone ou veja todos os clientes."
                : "Ao agendar o primeiro atendimento, o histórico do cliente aparece aqui."
            }
          />
        )}
        <div className="customer-table-footer">
          {visible.length} de {customers.length} clientes · valores de
          atendimentos concluídos
        </div>
      </section>
      {customer && (
        <Modal
          title="Histórico do cliente"
          subtitle="Um atendimento melhor começa por conhecer quem senta na cadeira."
          onClose={() => setSelected(null)}
        >
          <div className="modal-body">
            <div className="detail-person">
              <Avatar name={customer.name} />
              <div>
                <h3>{customer.name}</h3>
                <p>{customer.phone}</p>
              </div>
            </div>
            <div className="customer-history-stats">
              <span>
                <b>{customer.visits}</b>visitas concluídas
              </span>
              <span>
                <b>{money(customer.spent)}</b>em serviços
              </span>
            </div>
            <h3>Atendimentos</h3>
            <div>
              {customer.appointments.map((a) => (
                <button
                  className="customer-history-item"
                  key={a.id}
                  onClick={() => {
                    setSelected(null);
                    inspect(a);
                  }}
                >
                  <span>
                    <b>
                      {s.services.find((v) => v.id === a.serviceId)?.name ||
                        "Atendimento"}
                    </b>
                    <small>
                      {dateLabel(a.date, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}{" "}
                      · {time(a.start)} ·{" "}
                      {s.barbers.find((b) => b.id === a.barberId)?.name}
                    </small>
                  </span>
                  <Badge status={a.status} />
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
