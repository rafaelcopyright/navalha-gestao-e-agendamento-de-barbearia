import { useRef, useState } from "react";
import type { Appointment, Command, Snapshot } from "../types";
import {
  addDays,
  dateLabel,
  money,
  slots,
  time,
  today,
  validateAppointment,
} from "../lib/domain";
import { Avatar, Field, Modal } from "./ui";
import { Icon } from "./Icon";

export function BookingModal({
  snapshot: s,
  initialDate,
  initialBarber,
  existing,
  offline,
  save,
  onClose,
}: {
  snapshot: Snapshot;
  initialDate: string;
  initialBarber?: string;
  existing?: Appointment;
  offline: boolean;
  save: (command: Command) => Promise<void>;
  onClose: () => void;
}) {
  const [step, setStep] = useState(1);
  const [serviceId, setServiceId] = useState(
    existing?.serviceId || s.services.find((x) => x.active)?.id || "",
  );
  const [barberId, setBarberId] = useState(
    s.identity.role === "barber"
      ? s.identity.barberId!
      : existing?.barberId ||
          initialBarber ||
          s.barbers.find((x) => x.active)?.id ||
          "",
  );
  const [date, setDate] = useState(
    initialDate < today(s.shop.timezone) ? today(s.shop.timezone) : initialDate,
  );
  const [start, setStart] = useState<number | null>(null);
  const [customer, setCustomer] = useState(
    existing?.customer ||
      (s.identity.role === "client" && s.identity.name !== "Visitante"
        ? s.identity.name
        : ""),
  );
  const [phone, setPhone] = useState(existing?.phone || "");
  const [note, setNote] = useState(existing?.note || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const lock = useRef(false);
  const requestId = useRef(existing?.id || crypto.randomUUID());
  const service = s.services.find((x) => x.id === serviceId);
  const barber = s.barbers.find((x) => x.id === barberId);
  const available = slots(
    existing
      ? {
          ...s,
          appointments: s.appointments.filter((a) => a.id !== existing.id),
        }
      : s,
    barberId,
    serviceId,
    date,
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step !== 2 || lock.current) return;
    setError("");
    if (start === null || !service) {
      setError("Escolha um horário disponível.");
      return;
    }
    const appointment: Appointment = {
      id: requestId.current,
      shopId: s.shop.id,
      barberId,
      serviceId,
      clientId: s.identity.userId,
      customer: customer.trim(),
      phone,
      date,
      start,
      end: start + service.duration,
      price: service.price,
      status: "confirmed",
      note: note.trim(),
    };
    lock.current = true;
    setBusy(true);
    try {
      validateAppointment(s, appointment);
      await save({ type: existing ? "reschedule" : "book", appointment });
      setSuccess(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        success
          ? existing
            ? "Horário atualizado!"
            : "Horário reservado!"
          : existing
            ? "Reagendar atendimento"
            : "Novo agendamento"
      }
      subtitle={
        success
          ? "Tudo certo. Estamos te esperando."
          : existing
            ? "O horário anterior só será liberado quando você confirmar o novo."
            : "Um bom corte começa com um horário marcado."
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {success ? (
        <div className="modal-body">
          <div className="success-mark">
            <Icon name="check" size={32} />
          </div>
          <div className="booking-summary">
            <h3>{service?.name}</h3>
            <p>{barber?.name}</p>
            <strong>
              {dateLabel(date)} às {time(start!)}
            </strong>
            <p>
              {money(service?.price || 0)} · {service?.duration} min
            </p>
          </div>
          <button className="button primary full" onClick={onClose}>
            Voltar para a agenda
          </button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <div className="modal-body">
            <div className="steps">
              <span className={step === 1 ? "current" : ""}>
                1 <b>Serviço e horário</b>
              </span>
              <span className={step === 2 ? "current" : ""}>
                2 <b>Confirmação</b>
              </span>
            </div>
            {offline && (
              <div role="alert" className="notice warning">
                Você está offline. Aguarde a conexão para confirmar sua reserva.
              </div>
            )}
            {step === 1 ? (
              <>
                <fieldset>
                  <legend>O que vamos fazer?</legend>
                  <div className="service-options">
                    {s.services
                      .filter((x) => x.active)
                      .map((x) => (
                        <button
                          type="button"
                          key={x.id}
                          className={`service-option ${serviceId === x.id ? "selected" : ""}`}
                          onClick={() => {
                            setServiceId(x.id);
                            setStart(null);
                          }}
                          aria-pressed={serviceId === x.id}
                        >
                          <span className="service-symbol">
                            <Icon name="scissors" />
                          </span>
                          <span>
                            <b>{x.name}</b>
                            <small>{x.duration} minutos</small>
                          </span>
                          <strong>{money(x.price)}</strong>
                        </button>
                      ))}
                  </div>
                </fieldset>
                <Field label="Com qual profissional?">
                  <select
                    value={barberId}
                    onChange={(e) => {
                      setBarberId(e.target.value);
                      setStart(null);
                    }}
                    disabled={s.identity.role === "barber"}
                  >
                    {s.barbers
                      .filter((b) => b.active)
                      .map((b) => (
                        <option value={b.id} key={b.id}>
                          {b.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Qual dia?">
                  <input
                    type="date"
                    required
                    min={today(s.shop.timezone)}
                    max={addDays(today(s.shop.timezone), 365)}
                    value={date}
                    onChange={(e) => {
                      if (e.target.value) setDate(e.target.value);
                      setStart(null);
                    }}
                  />
                </Field>
                <fieldset>
                  <legend>
                    Horários disponíveis{" "}
                    <small>· {s.shop.timezone.replace("America/", "")}</small>
                  </legend>
                  <div className="slot-grid">
                    {available.map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={start === value}
                        className={`slot ${start === value ? "selected" : ""}`}
                        onClick={() => setStart(value)}
                      >
                        {time(value)}
                      </button>
                    ))}
                  </div>
                  {!available.length && (
                    <p className="notice">
                      Não há horários disponíveis neste dia. Escolha outra data
                      ou profissional.
                    </p>
                  )}
                </fieldset>
              </>
            ) : (
              <>
                <div className="booking-summary horizontal">
                  <Avatar name={barber?.name || ""} color={barber?.color} />
                  <div>
                    <b>{service?.name}</b>
                    <p>
                      {barber?.name} · {service?.duration} min
                    </p>
                    <strong>
                      {dateLabel(date)} · {time(start!)} ·{" "}
                      {money(service?.price || 0)}
                    </strong>
                  </div>
                </div>
                <Field label="Nome do cliente">
                  <input
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={100}
                    value={customer}
                    onChange={(e) => setCustomer(e.target.value)}
                    placeholder="Nome e sobrenome"
                  />
                </Field>
                <Field label="Celular com DDD">
                  <input
                    autoComplete="tel"
                    type="tel"
                    inputMode="tel"
                    required
                    maxLength={20}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                  />
                </Field>
                <Field label="Alguma observação? (opcional)">
                  <textarea
                    maxLength={500}
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Conte algo que o profissional precisa saber"
                  />
                </Field>
                <p className="muted text-sm">
                  O valor será acertado na barbearia. Não há cobrança pelo
                  aplicativo.
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
          </div>
          <div className="modal-footer">
            {step === 2 && (
              <button
                type="button"
                disabled={busy}
                className="button"
                onClick={() => {
                  setError("");
                  setStep(1);
                }}
              >
                Voltar
              </button>
            )}
            {step === 1 ? (
              <button
                key="continue"
                type="button"
                className="button primary grow"
                disabled={start === null || !available.includes(start)}
                onClick={(e) => {
                  e.preventDefault();
                  setStep(2);
                }}
              >
                Continuar <Icon name="arrow" size={17} />
              </button>
            ) : (
              <button
                key="confirm"
                type="submit"
                disabled={busy || offline}
                className="button primary grow"
              >
                {busy ? "Confirmando…" : "Confirmar agendamento"}
                <Icon name="check" size={17} />
              </button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
