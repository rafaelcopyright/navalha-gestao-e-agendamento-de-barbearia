import { useRef, useState, type FormEvent } from "react";
import type {
  Availability,
  Barber,
  Command,
  Service,
  Snapshot,
} from "../types";
import {
  addDays,
  dateLabel,
  hours,
  minutes,
  money,
  time,
  today,
} from "../lib/domain";
import { Avatar, Empty, Field, Modal } from "../components/ui";
import { Icon } from "../components/Icon";
import { cashCsv } from "../lib/csv";

type Props = {
  snapshot: Snapshot;
  save: (c: Command) => Promise<void>;
  offline: boolean;
};
function useSubmission(save: Props["save"]) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function submit(command: Command, done?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await save(command);
      done?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return { error, busy, submit };
}
export function Team({ snapshot: s, save, offline }: Props) {
  const [editing, setEditing] = useState<Barber | null>(null);
  const [adding, setAdding] = useState(false);
  const barbers = s.barbers.filter(
    (b) => s.identity.role === "owner" || b.id === s.identity.barberId,
  );
  return (
    <>
      <div className="section-intro">
        <div>
          <h2>
            {s.identity.role === "owner"
              ? "Uma boa equipe. Uma agenda organizada."
              : "Sua agenda, no seu ritmo."}
          </h2>
          <p>
            Defina o expediente e as pausas de cada dia, sem afetar horários já
            reservados.
          </p>
        </div>
        {s.identity.role === "owner" && (
          <button
            className="button"
            onClick={() => setAdding(true)}
            disabled={offline}
          >
            <Icon name="plus" size={17} />
            Adicionar profissional
          </button>
        )}
      </div>
      <div className="team-grid">
        {barbers.map((b) => {
          const h = hours(s, b.id, today(s.shop.timezone));
          const count = s.appointments.filter(
            (a) =>
              a.barberId === b.id &&
              a.date === today(s.shop.timezone) &&
              a.status !== "cancelled",
          ).length;
          return (
            <section className="panel team-card" key={b.id}>
              <div className="team-card-top">
                <Avatar name={b.name} color={b.color} />
                <span
                  className={`badge ${b.active ? "confirmed" : "cancelled"}`}
                >
                  <span />
                  {b.active ? "Ativo" : "Inativo"}
                </span>
              </div>
              <h3>{b.name}</h3>
              <p>Barbeiro</p>
              <div className="team-detail">
                <Icon name="clock" size={17} />
                <span>
                  {h.closed
                    ? "Sem expediente hoje"
                    : `${time(h.start)} às ${time(h.end)}`}
                </span>
              </div>
              <div className="team-detail">
                <Icon name="calendar" size={17} />
                <span>{count} agendamentos hoje</span>
              </div>
              <button
                className="button full"
                onClick={() => setEditing(b)}
                disabled={offline}
              >
                Alterar disponibilidade <Icon name="arrow" size={16} />
              </button>
            </section>
          );
        })}
      </div>
      {editing && (
        <AvailabilityModal
          snapshot={s}
          barber={editing}
          save={save}
          offline={offline}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && (
        <AddBarber
          snapshot={s}
          save={save}
          offline={offline}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
function AvailabilityModal({
  snapshot: s,
  barber,
  save,
  offline,
  onClose,
}: Props & { barber: Barber; onClose: () => void }) {
  const [date, setDate] = useState(today(s.shop.timezone));
  const [value, setValue] = useState<Availability>({
    ...hours(s, barber.id, date),
    id: crypto.randomUUID(),
  });
  const { error, busy, submit } = useSubmission(save);
  function changeDate(d: string) {
    setDate(d);
    setValue({ ...hours(s, barber.id, d), id: crypto.randomUUID() });
  }
  return (
    <Modal
      title="Disponibilidade"
      subtitle={barber.name}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ type: "availability", value }, onClose);
        }}
      >
        <div className="modal-body">
          <Field label="Dia da alteração">
            <input
              required
              type="date"
              min={today(s.shop.timezone)}
              value={date}
              onChange={(e) => changeDate(e.target.value)}
            />
          </Field>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={value.closed}
              onChange={(e) => setValue({ ...value, closed: e.target.checked })}
            />
            Não vou atender neste dia
          </label>
          <div className="form-grid">
            <Field label="Início do expediente">
              <input
                type="time"
                required
                disabled={value.closed}
                value={time(value.start)}
                onChange={(e) =>
                  setValue({ ...value, start: minutes(e.target.value) })
                }
              />
            </Field>
            <Field label="Fim do expediente">
              <input
                type="time"
                required
                disabled={value.closed}
                value={time(value.end)}
                onChange={(e) =>
                  setValue({ ...value, end: minutes(e.target.value) })
                }
              />
            </Field>
          </div>
          <div className="form-grid">
            <Field label="Início da pausa (opcional)">
              <input
                type="time"
                disabled={value.closed}
                value={value.breakStart === null ? "" : time(value.breakStart)}
                onChange={(e) =>
                  setValue({
                    ...value,
                    breakStart: e.target.value ? minutes(e.target.value) : null,
                  })
                }
              />
            </Field>
            <Field label="Fim da pausa (opcional)">
              <input
                type="time"
                disabled={value.closed}
                value={value.breakEnd === null ? "" : time(value.breakEnd)}
                onChange={(e) =>
                  setValue({
                    ...value,
                    breakEnd: e.target.value ? minutes(e.target.value) : null,
                  })
                }
              />
            </Field>
          </div>
          <p className="notice">
            Esta alteração vale apenas para {dateLabel(date)}. Horários já
            agendados precisam ser remarcados ou cancelados primeiro.
          </p>
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="button"
            onClick={onClose}
            disabled={busy}
          >
            Voltar
          </button>
          <button className="button primary" disabled={busy || offline}>
            {busy ? "Salvando…" : "Salvar disponibilidade"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function AddBarber({
  snapshot: s,
  save,
  offline,
  onClose,
}: Props & { onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const id = useRef(crypto.randomUUID());
  const { error, busy, submit } = useSubmission(save);
  return (
    <Modal
      title="Adicionar profissional"
      subtitle="O acesso fica vinculado ao e-mail informado."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(
            {
              type: "barber",
              value: {
                id: id.current,
                shopId: s.shop.id,
                name,
                active: true,
                color: ["sage", "blue", "amber"][s.barbers.length % 3],
              },
              email,
            },
            onClose,
          );
        }}
      >
        <div className="modal-body">
          <Field label="Nome completo">
            <input
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="E-mail do profissional">
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <p className="notice">
            O profissional deve criar uma conta com este e-mail e confirmá-lo
            para acessar a própria agenda.
          </p>
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button className="button primary" disabled={busy || offline}>
            {busy ? "Salvando…" : "Adicionar profissional"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Finance({
  snapshot: s,
  save,
  offline,
  initialRange,
}: Props & { initialRange?: { from: string; to: string } }) {
  const [from, setFrom] = useState(
    initialRange?.from || today(s.shop.timezone).slice(0, 7) + "-01",
  );
  const [to, setTo] = useState(initialRange?.to || today(s.shop.timezone));
  const [adding, setAdding] = useState(false);
  const rangeError =
    !from || !to
      ? "Informe a data inicial e a data final para consultar o caixa."
      : from > to
        ? "A data final precisa ser igual ou posterior à data inicial."
        : "";
  const entries = s.cash
    .filter((e) => !rangeError && e.date >= from && e.date <= to)
    .sort((a, b) => b.date.localeCompare(a.date));
  const income = entries
    .filter((e) => e.kind === "income")
    .reduce((sum, e) => sum + e.amount, 0);
  const expense = entries
    .filter((e) => e.kind === "expense")
    .reduce((sum, e) => sum + e.amount, 0);
  function exportCsv() {
    const blob = new Blob([cashCsv(entries)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `caixa-${from}-${to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <div className="finance-filters">
        <Field label="De">
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="Até">
          <input
            type="date"
            min={from}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <button
          className="button"
          disabled={!entries.length}
          onClick={exportCsv}
        >
          <Icon name="download" size={17} />
          Exportar CSV
        </button>
        <button
          className="button primary"
          disabled={offline}
          onClick={() => setAdding(true)}
        >
          <Icon name="plus" size={17} />
          Novo lançamento
        </button>
      </div>
      {rangeError && (
        <p className="notice error" role="alert">
          {rangeError}
        </p>
      )}
      {!rangeError && (
        <>
          <div className="finance-stats">
            <section className="stat">
              <span className="stat-label">Entradas</span>
              <strong className="income">{money(income)}</strong>
              <p>Atendimentos e lançamentos</p>
            </section>
            <section className="stat">
              <span className="stat-label">Saídas</span>
              <strong>{money(expense)}</strong>
              <p>Despesas registradas</p>
            </section>
            <section className="stat accent">
              <span className="stat-label">Saldo do período</span>
              <strong>{money(income - expense)}</strong>
              <p>
                {dateLabel(from)} a {dateLabel(to)}
              </p>
            </section>
          </div>
          <section className="panel">
            <div className="panel-heading">
              <h2>Movimentações de caixa</h2>
              <span className="muted text-sm">
                {entries.length} lançamentos
              </span>
            </div>
            {entries.length ? (
              entries.map((e) => (
                <div className="cash-row" key={e.id}>
                  <span className={`cash-icon ${e.kind}`}>
                    <Icon
                      name="arrow"
                      size={18}
                      style={{
                        transform:
                          e.kind === "income"
                            ? "rotate(45deg)"
                            : "rotate(-45deg)",
                      }}
                    />
                  </span>
                  <span className="row-info">
                    <b>{e.description}</b>
                    <small>
                      {dateLabel(e.date)} ·{" "}
                      {e.kind === "income" ? "Entrada" : "Saída"}
                    </small>
                  </span>
                  <strong className={e.kind === "income" ? "income" : ""}>
                    {e.kind === "expense" ? "− " : "+ "}
                    {money(e.amount)}
                  </strong>
                </div>
              ))
            ) : (
              <Empty
                title="Nenhum lançamento neste período"
                description="Ao concluir um atendimento, a entrada será registrada aqui automaticamente."
              />
            )}
          </section>
        </>
      )}
      <p className="muted text-sm mt-5">
        Este é um registro de caixa. Nenhuma cobrança ou transferência é
        realizada pelo aplicativo.
      </p>
      {adding && (
        <CashModal
          snapshot={s}
          save={save}
          offline={offline}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
function CashModal({
  snapshot: s,
  save,
  offline,
  onClose,
}: Props & { onClose: () => void }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [date, setDate] = useState(today(s.shop.timezone));
  const id = useRef(crypto.randomUUID());
  const { error, busy, submit } = useSubmission(save);
  return (
    <Modal
      title="Novo lançamento"
      subtitle="Mantenha o caixa da barbearia em dia."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(
            {
              type: "cash",
              value: {
                id: id.current,
                shopId: s.shop.id,
                date,
                description,
                amount: Math.round(Number(amount) * 100),
                kind,
                appointmentId: null,
              },
            },
            onClose,
          );
        }}
      >
        <div className="modal-body">
          <Field label="Tipo">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as "income" | "expense")}
            >
              <option value="expense">Saída / despesa</option>
              <option value="income">Entrada / receita</option>
            </select>
          </Field>
          <Field label="Descrição">
            <input
              required
              maxLength={200}
              placeholder="Ex.: compra de produtos"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="form-grid">
            <Field label="Valor (R$)">
              <input
                type="number"
                min="0.01"
                step="0.01"
                max="1000000"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <Field label="Data">
              <input
                type="date"
                required
                max={today(s.shop.timezone)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </div>
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button className="button primary" disabled={busy || offline}>
            {busy ? "Salvando…" : "Salvar lançamento"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Settings({ snapshot: s, save, offline }: Props) {
  const [shop, setShop] = useState(s.shop);
  const [service, setService] = useState<Service | null>(null);
  const { error, busy, submit } = useSubmission(save);
  const [success, setSuccess] = useState(false);
  return (
    <div className="settings-layout">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Informações da barbearia</h2>
            <p className="muted text-sm mt-1">
              Esses dados aparecem para seus clientes.
            </p>
          </div>
        </div>
        <form
          className="settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            setSuccess(false);
            void submit({ type: "shop", value: shop }, () => setSuccess(true));
          }}
        >
          <Field label="Nome da barbearia">
            <input
              value={shop.name}
              required
              minLength={2}
              maxLength={100}
              onChange={(e) => setShop({ ...shop, name: e.target.value })}
            />
          </Field>
          <Field label="Endereço">
            <input
              value={shop.address}
              maxLength={250}
              onChange={(e) => setShop({ ...shop, address: e.target.value })}
            />
          </Field>
          <Field label="Telefone">
            <input
              type="tel"
              value={shop.phone}
              maxLength={20}
              onChange={(e) => setShop({ ...shop, phone: e.target.value })}
            />
          </Field>
          <h3 className="mt-3">Expediente padrão</h3>
          <div className="form-grid">
            <Field label="Abertura">
              <input
                type="time"
                required
                value={time(shop.open)}
                onChange={(e) =>
                  setShop({ ...shop, open: minutes(e.target.value) })
                }
              />
            </Field>
            <Field label="Fechamento">
              <input
                type="time"
                required
                value={time(shop.close)}
                onChange={(e) =>
                  setShop({ ...shop, close: minutes(e.target.value) })
                }
              />
            </Field>
          </div>
          <fieldset>
            <legend>Dias de funcionamento</legend>
            <div className="day-checkboxes">
              {["D", "S", "T", "Q", "Q", "S", "S"].map((label, day) => (
                <label
                  key={day}
                  className={shop.days.includes(day) ? "selected" : ""}
                >
                  <input
                    type="checkbox"
                    aria-label={
                      [
                        "Domingo",
                        "Segunda-feira",
                        "Terça-feira",
                        "Quarta-feira",
                        "Quinta-feira",
                        "Sexta-feira",
                        "Sábado",
                      ][day]
                    }
                    checked={shop.days.includes(day)}
                    onChange={(e) =>
                      setShop({
                        ...shop,
                        days: e.target.checked
                          ? [...shop.days, day].sort()
                          : shop.days.filter((d) => d !== day),
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className="notice success" role="status">
              Informações atualizadas.
            </p>
          )}
          <button className="button primary" disabled={busy || offline}>
            {busy ? "Salvando…" : "Salvar alterações"}
          </button>
        </form>
      </section>
      <section className="panel services-panel">
        <div className="panel-heading">
          <h2>Serviços e valores</h2>
          <button
            aria-label="Adicionar serviço"
            className="icon-button"
            disabled={offline}
            onClick={() =>
              setService({
                id: crypto.randomUUID(),
                shopId: s.shop.id,
                name: "",
                duration: 30,
                price: 0,
                active: true,
              })
            }
          >
            <Icon name="plus" />
          </button>
        </div>
        {s.services.map((v) => (
          <button
            key={v.id}
            className="service-edit-row"
            disabled={offline}
            onClick={() => setService(v)}
          >
            <span className="service-symbol">
              <Icon name="scissors" />
            </span>
            <span className="row-info">
              <b>{v.name}</b>
              <small>
                {v.duration} min ·{" "}
                {v.active ? "Ativo" : "Oculto para novas reservas"}
              </small>
            </span>
            <strong>{money(v.price)}</strong>
            <Icon name="chevron" size={16} />
          </button>
        ))}
      </section>
      {service && (
        <ServiceModal
          snapshot={s}
          service={service}
          offline={offline}
          save={save}
          onClose={() => setService(null)}
        />
      )}
    </div>
  );
}
function ServiceModal({
  service,
  save,
  offline,
  onClose,
}: Props & { service: Service; onClose: () => void }) {
  const [value, setValue] = useState(service);
  const { error, busy, submit } = useSubmission(save);
  return (
    <Modal
      title={service.name ? "Editar serviço" : "Novo serviço"}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ type: "service", value }, onClose);
        }}
      >
        <div className="modal-body">
          <Field label="Nome do serviço">
            <input
              required
              maxLength={100}
              value={value.name}
              onChange={(e) => setValue({ ...value, name: e.target.value })}
            />
          </Field>
          <div className="form-grid">
            <Field label="Duração (minutos)">
              <input
                type="number"
                min={15}
                max={240}
                step={15}
                required
                value={value.duration}
                onChange={(e) =>
                  setValue({ ...value, duration: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Valor (R$)">
              <input
                type="number"
                min={0}
                max={10000}
                step="0.01"
                required
                value={value.price / 100}
                onChange={(e) =>
                  setValue({
                    ...value,
                    price: Math.round(Number(e.target.value) * 100),
                  })
                }
              />
            </Field>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={value.active}
              onChange={(e) => setValue({ ...value, active: e.target.checked })}
            />
            Disponível para novos agendamentos
          </label>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button className="button primary" disabled={busy || offline}>
            {busy ? "Salvando…" : "Salvar serviço"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
