import { useRef, useState } from "react";
import type { Appointment, Command, Snapshot } from "../types";
import { canManage, dateLabel, money, time } from "../lib/domain";
import { Avatar, Badge, Modal } from "./ui";
import { Icon } from "./Icon";
export function AppointmentModal({
  appointment: a,
  snapshot: s,
  offline,
  save,
  onClose,
  onReschedule,
}: {
  appointment: Appointment;
  snapshot: Snapshot;
  offline: boolean;
  save: (c: Command) => Promise<void>;
  onClose: () => void;
  onReschedule: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [copied, setCopied] = useState(false);
  const lock = useRef(false);
  const barber = s.barbers.find((b) => b.id === a.barberId);
  const allowed = canManage(s.identity, a.barberId);
  async function update(status: "cancelled" | "completed") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await save({ type: "status", id: a.id, status });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <Modal
      title="Detalhes do agendamento"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-body">
        <div className="detail-person">
          <Avatar name={a.customer} />
          <div>
            <h3>{a.customer}</h3>
            <p>{a.phone}</p>
          </div>
          <Badge status={a.status} />
        </div>
        <dl className="detail-list">
          <div>
            <dt>Serviço</dt>
            <dd>{s.services.find((x) => x.id === a.serviceId)?.name}</dd>
          </div>
          <div>
            <dt>Profissional</dt>
            <dd>{barber?.name}</dd>
          </div>
          <div>
            <dt>Data</dt>
            <dd>
              {dateLabel(a.date, {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </dd>
          </div>
          <div>
            <dt>Horário</dt>
            <dd>
              {time(a.start)} – {time(a.end)}
            </dd>
          </div>
          <div>
            <dt>Valor</dt>
            <dd>{money(a.price)}</dd>
          </div>
          {a.note && (
            <div>
              <dt>Observação</dt>
              <dd>{a.note}</dd>
            </div>
          )}
        </dl>
        {a.status === "confirmed" &&
          (allowed || a.clientId === s.identity.userId) && (
            <div className="reminder-action">
              <button
                type="button"
                className="button full"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `Olá, ${a.customer.split(" ")[0]}! Seu horário na ${s.shop.name} está marcado para ${dateLabel(a.date)}, às ${time(a.start)}, com ${barber?.name || "nosso profissional"}. Serviço: ${s.services.find((v) => v.id === a.serviceId)?.name || "atendimento"}. Esperamos você!`,
                    );
                    setCopied(true);
                    setError("");
                  } catch {
                    setError(
                      "Não foi possível copiar. Verifique a permissão da área de transferência do navegador.",
                    );
                  }
                }}
              >
                <Icon name="message" size={17} />
                {copied ? "Lembrete copiado" : "Copiar lembrete do atendimento"}
              </button>
              <small role={copied ? "status" : undefined}>
                {copied
                  ? "Pronto para colar e enviar pelo seu canal de atendimento."
                  : "Você revisa e envia a mensagem. Nenhum envio é automático."}
              </small>
            </div>
          )}
        {a.status === "confirmed" &&
          (allowed || a.clientId === s.identity.userId) && (
            <button
              className="button full"
              disabled={offline || busy}
              onClick={onReschedule}
            >
              Reagendar atendimento
            </button>
          )}
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        {confirmCancel && (
          <p className="notice warning">
            Cancelar este agendamento? O horário ficará disponível para outra
            pessoa.
          </p>
        )}
      </div>
      {a.status === "confirmed" && (
        <div className="modal-footer">
          {(allowed || a.clientId === s.identity.userId) && (
            <button
              className="button danger"
              disabled={offline || busy}
              onClick={() =>
                confirmCancel
                  ? void update("cancelled")
                  : setConfirmCancel(true)
              }
            >
              {confirmCancel ? "Sim, cancelar horário" : "Cancelar agendamento"}
            </button>
          )}
          {allowed && !confirmCancel && (
            <button
              className="button primary"
              disabled={offline || busy}
              onClick={() => void update("completed")}
            >
              {busy ? "Salvando…" : "Concluir atendimento"}
            </button>
          )}
          {confirmCancel && (
            <button className="button" onClick={() => setConfirmCancel(false)}>
              Manter horário
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
