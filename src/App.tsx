import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import type { Appointment, Command, Role, Snapshot } from "./types";
import {
  clearPrivateCache,
  demoMode,
  resetDemo,
  execute,
  loadSnapshot,
  setDemoRole,
  subscribe,
  supabase,
} from "./lib/repository";
import { dateLabel, today } from "./lib/domain";
import { Icon } from "./components/Icon";
import { Avatar, Modal } from "./components/ui";
import { Agenda, ClientAgenda } from "./pages/Agenda";
import { Overview } from "./pages/Overview";
import { Customers } from "./pages/Customers";
const BookingModal = lazy(() =>
  import("./components/BookingModal").then((m) => ({
    default: m.BookingModal,
  })),
);
const AppointmentModal = lazy(() =>
  import("./components/AppointmentModal").then((m) => ({
    default: m.AppointmentModal,
  })),
);
const AuthModal = lazy(() =>
  import("./components/AuthModal").then((m) => ({ default: m.AuthModal })),
);
const Finance = lazy(() =>
  import("./pages/Management").then((m) => ({ default: m.Finance })),
);
const Settings = lazy(() =>
  import("./pages/Management").then((m) => ({ default: m.Settings })),
);
const Team = lazy(() =>
  import("./pages/Management").then((m) => ({ default: m.Team })),
);

type Page =
  "overview" | "agenda" | "customers" | "team" | "finance" | "settings";
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
const nav = [
  { id: "overview" as const, label: "Visão geral", icon: "grid" },
  { id: "agenda" as const, label: "Agenda", icon: "calendar" },
  { id: "customers" as const, label: "Clientes", icon: "users" },
  { id: "team" as const, label: "Equipe", icon: "scissors" },
  { id: "finance" as const, label: "Financeiro", icon: "wallet" },
  { id: "settings" as const, label: "Configurações", icon: "settings" },
];
export default function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState<Page>("overview");
  const [date, setDate] = useState(today());
  const [financeRange, setFinanceRange] = useState<
    { from: string; to: string } | undefined
  >();
  const [online, setOnline] = useState(navigator.onLine);
  const [cached, setCached] = useState(false);
  const [booking, setBooking] = useState<{
    barberId?: string;
    existing?: Appointment;
  } | null>(null);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [auth, setAuth] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [notice, setNotice] = useState("");
  const [help, setHelp] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(
    matchMedia("(display-mode: standalone)").matches,
  );
  const generation = useRef(0);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = await loadSnapshot();
      if (request !== generation.current) return;
      setSnapshot(result.snapshot);
      setCached(result.cached);
      setError("");
    } catch (err) {
      if (request === generation.current) setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const unsubscribe = subscribe(() => void refresh());
    const connectivity = () => {
      setOnline(navigator.onLine);
      void refresh();
    };
    const focus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    const timer = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState === "visible")
        void refresh();
    }, 30000);
    const authSub = supabase?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" || event === "SIGNED_IN") {
        generation.current++;
        setSnapshot(null);
        setBooking(null);
        setSelected(null);
        setPage("overview");
      }
      if (event === "PASSWORD_RECOVERY") {
        setRecovery(true);
        setAuth(true);
      }
      setTimeout(() => void refresh(), 0);
    });
    return () => {
      unsubscribe();
      authSub?.data.subscription.unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [refresh]);
  useEffect(() => {
    const listener = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", listener);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", listener);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function save(command: Command) {
    if (!online || cached)
      throw new Error(
        "A agenda está offline ou desatualizada. Atualize a conexão antes de salvar.",
      );
    await execute(command);
    await refresh();
    setNotice(
      command.type === "book"
        ? "Agendamento confirmado."
        : "Alteração salva com sucesso.",
    );
  }
  function book(barberId?: string) {
    if (!snapshot?.identity.userId) {
      setAuth(true);
      return;
    }
    if (page === "overview") setDate(today(snapshot.shop.timezone));
    setBooking({ barberId });
  }
  async function logout() {
    try {
      clearPrivateCache();
      await supabase?.auth.signOut({ scope: "local" });
      setSnapshot(null);
      setPage("agenda");
      void refresh();
    } catch {
      setNotice("Não foi possível sair. Tente novamente.");
    }
  }
  async function install() {
    if (installEvent) {
      await installEvent.prompt();
      await installEvent.userChoice;
      setInstallEvent(null);
    } else setHelp(true);
  }
  const role = snapshot?.identity.role || "client";
  const offline = !online || cached;
  const visibleNav = nav.filter(
    (n) =>
      role === "owner" ||
      (role === "barber" && ["agenda", "team"].includes(n.id)) ||
      n.id === "agenda",
  );
  const currentPage = visibleNav.some((n) => n.id === page) ? page : "agenda";
  const titles = {
    overview: "Visão geral",
    customers: "Clientes",
    agenda: role === "client" ? "Seu horário, sem complicação" : "Agenda",
    team: role === "barber" ? "Minha disponibilidade" : "Equipe",
    finance: "Financeiro",
    settings: "Configurações",
  };
  const subtitles = {
    overview: `Tudo pronto para mais um dia, ${snapshot?.identity.name.split(" ")[0] || "por aqui"}.`,
    customers: "Transforme atendimentos em relações que duram.",
    agenda:
      role === "client"
        ? "Um cuidado com você. Um horário que combina com sua rotina."
        : "Tudo no seu tempo. Cada cliente no seu horário.",
    team: "Quem faz a diferença, todos os dias.",
    finance: "Acompanhe as entradas, as saídas e o resultado da barbearia.",
    settings: "Deixe tudo do jeito da sua barbearia.",
  };
  return (
    <Suspense
      fallback={
        <div className="loading-state" role="status">
          <span className="spinner" />
          <p>Abrindo a tela…</p>
        </div>
      }
    >
      <div className="app-shell">
        <a className="skip-link" href="#main-content">
          Ir para o conteúdo
        </a>
        <aside className="sidebar">
          <a
            href="#"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              setPage(role === "owner" ? "overview" : "agenda");
            }}
          >
            <span className="brand-icon">
              <Icon name="scissors" size={27} />
            </span>
            <span>
              navalha<span className="brand-caption">GESTÃO DE BARBEARIAS</span>
            </span>
          </a>
          <div className="shop-switcher">
            <div className="shop-mark">
              {(snapshot?.shop.name || "Studio Navalha")
                .split(" ")
                .map((w) => w[0])
                .slice(0, 2)
                .join("")}
            </div>
            <div>
              <strong>{snapshot?.shop.name || "Sua barbearia"}</strong>
              <small>
                {role === "owner"
                  ? "Painel do proprietário"
                  : role === "barber"
                    ? "Painel do profissional"
                    : "Área do cliente"}
              </small>
            </div>
          </div>
          <span className="nav-caption">PRINCIPAL</span>
          <nav aria-label="Navegação principal">
            {visibleNav.map((n) => (
              <button
                key={n.id}
                className={`nav-item ${currentPage === n.id ? "active" : ""}`}
                aria-current={currentPage === n.id ? "page" : undefined}
                onClick={() => setPage(n.id)}
              >
                <Icon name={n.icon} size={20} />
                <span>
                  {n.id === "team" && role === "barber"
                    ? "Disponibilidade"
                    : n.label}
                </span>
                {n.id === "agenda" && (
                  <span className="nav-count">
                    {snapshot?.appointments.filter(
                      (a) =>
                        a.date === today() &&
                        a.status === "confirmed" &&
                        (role === "owner" ||
                          a.barberId === snapshot.identity.barberId ||
                          a.clientId === snapshot.identity.userId),
                    ).length || 0}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="install-card">
              <span className="install-icon">
                <Icon name="download" size={19} />
              </span>
              <strong>
                {installed
                  ? "Pronto para acompanhar você"
                  : "Sua barbearia no bolso"}
              </strong>
              <p>
                {installed
                  ? "Você está usando o app instalado."
                  : "Instale o app e tenha sua agenda sempre por perto."}
              </p>
              <button
                className="button full"
                onClick={() => void install()}
                disabled={installed}
              >
                {installed ? "App instalado" : "Instalar aplicativo"}
                <Icon name="arrow" size={15} />
              </button>
            </div>
            <button
              className="profile"
              onClick={() =>
                snapshot?.identity.userId && !demoMode
                  ? void logout()
                  : setHelp(true)
              }
            >
              <Avatar small name={snapshot?.identity.name || "Visitante"} />
              <span>
                <strong>{snapshot?.identity.name || "Visitante"}</strong>
                <small>
                  {role === "owner"
                    ? "Proprietário"
                    : role === "barber"
                      ? "Barbeiro"
                      : "Cliente"}
                </small>
              </span>
              <Icon name={demoMode ? "more" : "logout"} size={18} />
            </button>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <div className="breadcrumb">
              <span>{snapshot?.shop.name || "Navalha"}</span>
              <Icon name="chevron" size={13} />
              <b>{titles[currentPage]}</b>
            </div>
            <div className="topbar-actions">
              <span className={`connection ${offline ? "is-offline" : ""}`}>
                <i />
                {offline
                  ? "Offline"
                  : demoMode
                    ? "Modo demonstração"
                    : "Conectado"}
              </span>
              {demoMode ? (
                <select
                  className="role-switch"
                  aria-label="Perfil de demonstração"
                  value={role}
                  onChange={(e) => {
                    setDemoRole(e.target.value as Role);
                    setPage(e.target.value === "owner" ? "overview" : "agenda");
                    setSelected(null);
                    setBooking(null);
                    void refresh();
                  }}
                >
                  <option value="owner">Proprietário</option>
                  <option value="barber">Barbeiro</option>
                  <option value="client">Cliente</option>
                </select>
              ) : (
                <button
                  className="button small-button"
                  onClick={() =>
                    snapshot?.identity.userId ? void logout() : setAuth(true)
                  }
                >
                  {snapshot?.identity.userId ? "Sair" : "Entrar"}
                </button>
              )}
            </div>
          </header>
          <main id="main-content">
            <div className="page-heading">
              <div>
                <div className="page-eyebrow">
                  {dateLabel(today(), {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                </div>
                <h1>
                  {titles[currentPage]}
                  <span className="heading-dot">.</span>
                </h1>
                <p>{subtitles[currentPage]}</p>
              </div>
              {["agenda", "overview"].includes(currentPage) && (
                <button
                  className="button primary new-booking"
                  disabled={offline || !snapshot}
                  onClick={() => book()}
                >
                  <Icon name="plus" size={18} />
                  <span>
                    {role === "client" ? "Agendar horário" : "Novo agendamento"}
                  </span>
                </button>
              )}
            </div>
            {demoMode && (
              <div className="demo-notice">
                <Icon name="shield" size={15} />
                <span>
                  Ambiente de demonstração <b>·</b> Explore os perfis com dados
                  fictícios.
                </span>
                <button
                  className="text-button demo-reset"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Restaurar os dados fictícios da demonstração? As alterações feitas neste ambiente serão substituídas.",
                      )
                    ) {
                      resetDemo();
                      void refresh();
                      setNotice("Demonstração restaurada para apresentar.");
                    }
                  }}
                >
                  Restaurar demonstração
                </button>
              </div>
            )}
            {offline && (
              <div role="status" className="notice warning offline-banner">
                <Icon name="wifi" />
                <div>
                  <strong>
                    {!online
                      ? "Você está offline."
                      : "Não foi possível atualizar a agenda."}
                  </strong>{" "}
                  Exibindo a última versão salva
                  {snapshot
                    ? ` em ${new Date(snapshot.updatedAt).toLocaleString("pt-BR")}`
                    : ""}
                  . Você pode consultar os horários, mas precisa de conexão para
                  salvar.
                </div>
                <button
                  className="button small-button"
                  onClick={() => void refresh()}
                >
                  Atualizar
                </button>
              </div>
            )}
            {needRefresh && (
              <div className="notice">
                Uma nova versão está disponível. Finalize sua edição antes de
                atualizar.{" "}
                <button
                  className="text-button"
                  onClick={() => void updateServiceWorker(true)}
                >
                  Atualizar aplicativo
                </button>
              </div>
            )}
            {error && (
              <div className="notice error" role="alert">
                {error}{" "}
                <button className="text-button" onClick={() => void refresh()}>
                  Tentar novamente
                </button>
              </div>
            )}
            {!snapshot ? (
              <div className="loading-state" role="status">
                <span className="spinner" />
                <p>
                  {error
                    ? "Aguardando conexão com a barbearia."
                    : "Organizando sua agenda…"}
                </p>
              </div>
            ) : (
              <>
                {currentPage === "overview" && role === "owner" && (
                  <Overview
                    snapshot={snapshot}
                    navigate={(next, range) => {
                      if (range) setFinanceRange(range);
                      setPage(next);
                    }}
                    inspect={setSelected}
                  />
                )}
                {currentPage === "customers" && role === "owner" && (
                  <Customers snapshot={snapshot} inspect={setSelected} />
                )}
                {currentPage === "agenda" &&
                  (role === "client" ? (
                    <ClientAgenda
                      snapshot={snapshot}
                      book={() => book()}
                      inspect={setSelected}
                    />
                  ) : (
                    <Agenda
                      snapshot={snapshot}
                      date={date}
                      setDate={setDate}
                      book={book}
                      inspect={setSelected}
                    />
                  ))}
                {currentPage === "team" && (
                  <Team snapshot={snapshot} save={save} offline={offline} />
                )}
                {currentPage === "finance" && role === "owner" && (
                  <Finance
                    snapshot={snapshot}
                    save={save}
                    offline={offline}
                    initialRange={financeRange}
                  />
                )}
                {currentPage === "settings" && role === "owner" && (
                  <Settings snapshot={snapshot} save={save} offline={offline} />
                )}
              </>
            )}
            <footer className="app-footer">
              <span>Feito para simplificar o seu dia.</span>
              <span>
                navalha <span className="footer-dot">/</span> gestão de
                barbearias
              </span>
            </footer>
          </main>
        </div>
        <nav className="mobile-nav" aria-label="Navegação móvel">
          {visibleNav
            .filter(
              (n) =>
                role !== "owner" ||
                ["overview", "agenda", "customers", "finance"].includes(n.id),
            )
            .map((n) => (
              <button
                key={n.id}
                className={currentPage === n.id ? "active" : ""}
                aria-current={currentPage === n.id ? "page" : undefined}
                onClick={() => setPage(n.id)}
              >
                <Icon name={n.icon} size={21} />
                <span>
                  {n.id === "team" && role === "barber" ? "Horários" : n.label}
                </span>
              </button>
            ))}
          <button
            onClick={() => (role === "owner" ? setHelp(true) : void install())}
          >
            <Icon name={role === "owner" ? "more" : "download"} size={21} />
            <span>{role === "owner" ? "Mais" : "Instalar"}</span>
          </button>
        </nav>
        <Suspense
          fallback={
            <div className="toast modal-loading" role="status">
              Abrindo a janela…
            </div>
          }
        >
          {booking && snapshot && (
            <BookingModal
              snapshot={snapshot}
              initialDate={booking.existing?.date || date}
              initialBarber={booking.barberId}
              existing={booking.existing}
              offline={offline}
              save={save}
              onClose={() => setBooking(null)}
            />
          )}
          {selected && snapshot && (
            <AppointmentModal
              appointment={
                snapshot.appointments.find((a) => a.id === selected.id) ||
                selected
              }
              snapshot={snapshot}
              offline={offline}
              save={save}
              onClose={() => setSelected(null)}
              onReschedule={() => {
                setBooking({ existing: selected });
                setSelected(null);
              }}
            />
          )}
          {auth && (
            <AuthModal
              recovery={recovery}
              onClose={() => {
                setAuth(false);
                setRecovery(false);
              }}
            />
          )}
        </Suspense>
        {help && (
          <Modal
            title={
              role === "owner"
                ? "Sua barbearia, do seu jeito"
                : "Sua barbearia no bolso"
            }
            onClose={() => setHelp(false)}
          >
            <div className="modal-body">
              {role === "owner" && (
                <div className="more-actions">
                  <button
                    className="button"
                    onClick={() => {
                      setPage("team");
                      setHelp(false);
                    }}
                  >
                    <Icon name="users" />
                    Equipe e disponibilidade
                  </button>
                  <button
                    className="button"
                    onClick={() => {
                      setPage("settings");
                      setHelp(false);
                    }}
                  >
                    <Icon name="settings" />
                    Configurações e serviços
                  </button>
                  <button
                    className="button"
                    disabled={installed}
                    onClick={() => {
                      if (installEvent) void install();
                      else
                        setNotice(
                          "Use o menu do navegador para instalar o aplicativo.",
                        );
                    }}
                  >
                    <Icon name="download" />
                    {installed ? "Aplicativo instalado" : "Instalar aplicativo"}
                  </button>
                </div>
              )}
              <p>
                No Chrome ou Edge, abra o menu do navegador e escolha{" "}
                <strong>Instalar Navalha</strong>. No iPhone, use o Safari:{" "}
                <strong>Compartilhar → Adicionar à Tela de Início</strong>.
              </p>
              <p className="notice">
                A instalação e o funcionamento offline completo estão
                disponíveis na versão de produção, servida por HTTPS ou
                localhost. Consulte a agenda conectado uma vez para salvá-la
                neste aparelho.
              </p>
              {demoMode && (
                <p className="muted text-sm">
                  Você está em uma demonstração. Os perfis podem ser alternados
                  no topo da tela.
                </p>
              )}
            </div>
          </Modal>
        )}
        {notice && (
          <div className="toast" role="status">
            <Icon name="check" size={18} />
            {notice}
            <button
              className="icon-button"
              aria-label="Fechar aviso"
              onClick={() => setNotice("")}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      </div>
    </Suspense>
  );
}
