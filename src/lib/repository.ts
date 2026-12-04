import { createClient } from "@supabase/supabase-js";
import type { Command, Role, Snapshot } from "../types";
import { applyCommand } from "./domain";
import { createDemo, demoIdentity } from "./demo";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase =
  url && key && import.meta.env.MODE !== "demo" ? createClient(url, key) : null;
export const demoMode = !supabase;
const slug = import.meta.env.VITE_SHOP_SLUG || "studio-navalha";
const demoKey = "navalha:demo:v2";
export function resetDemo() {
  if (supabase) return;
  localStorage.setItem(demoKey, JSON.stringify(createDemo()));
}
const offlineUserKey = `navalha:offline-user:${slug}`;
let demoRole: Role = "owner";
export const setDemoRole = (role: Role) => {
  demoRole = role;
};
export function clearPrivateCache() {
  for (const key of Object.keys(localStorage))
    if (
      key.startsWith("navalha:cache:") ||
      key.startsWith("navalha:offline-user:")
    )
      localStorage.removeItem(key);
}
async function cacheKey() {
  // Avoid an expired JWT triggering a network refresh before an offline read.
  if (!navigator.onLine)
    return `navalha:cache:${slug}:${localStorage.getItem(offlineUserKey) || "public"}`;
  const session = await supabase?.auth.getSession();
  const userId = session?.data.session?.user.id || "public";
  try {
    localStorage.setItem(offlineUserKey, userId);
  } catch {
    /* Storage can be unavailable. */
  }
  return `navalha:cache:${slug}:${userId}`;
}
function readDemo(): Snapshot {
  const stored = localStorage.getItem(demoKey);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Snapshot;
      if (
        parsed.shop?.id === "demo-navalha" &&
        Array.isArray(parsed.appointments)
      )
        return parsed;
    } catch {
      /* Recover a corrupted demo store. */
    }
  }
  const state = createDemo();
  localStorage.setItem(demoKey, JSON.stringify(state));
  return state;
}
function maskDemo(s: Snapshot): Snapshot {
  s.identity = demoIdentity(demoRole);
  if (demoRole !== "owner") s.cash = [];
  s.appointments = s.appointments.map((a) =>
    demoRole === "owner" ||
    (demoRole === "barber" && a.barberId === s.identity.barberId) ||
    a.clientId === s.identity.userId
      ? a
      : {
          ...a,
          customer: "Horário ocupado",
          phone: "",
          note: "",
          clientId: null,
        },
  );
  return s;
}
export async function loadSnapshot(): Promise<{
  snapshot: Snapshot;
  cached: boolean;
}> {
  if (!supabase)
    return { snapshot: maskDemo(readDemo()), cached: !navigator.onLine };
  const storageKey = await cacheKey();
  try {
    if (!navigator.onLine) throw new Error("offline");
    const { data, error } = await supabase.rpc("app_snapshot", {
      p_slug: slug,
    });
    if (error) throw error;
    const snapshot = data as Snapshot;
    try {
      localStorage.setItem(storageKey, JSON.stringify(snapshot));
    } catch {
      /* Reading still works when device storage is full. */
    }
    return { snapshot, cached: false };
  } catch (error) {
    const cached = localStorage.getItem(storageKey);
    if (cached) {
      try {
        return { snapshot: JSON.parse(cached), cached: true };
      } catch {
        localStorage.removeItem(storageKey);
      }
    }
    throw new Error(
      navigator.onLine
        ? "Não foi possível carregar a barbearia. Verifique a conexão e tente novamente."
        : "Você está offline e ainda não há uma agenda salva neste aparelho.",
    );
  }
}
export async function execute(command: Command): Promise<void> {
  if (!navigator.onLine)
    throw new Error(
      "Você está offline. Conecte-se à internet para salvar com segurança.",
    );
  if (supabase) {
    const { error } = await supabase.rpc("app_command", {
      p_slug: slug,
      p_command: command,
    });
    if (error) {
      if (error.code === "23P01")
        throw new Error(
          "Este horário acabou de ser ocupado. Escolha outro horário.",
        );
      if (error.code === "P0001") throw new Error(error.message);
      throw new Error(
        "Não foi possível confirmar a alteração. Atualize a agenda antes de tentar novamente.",
      );
    }
    return;
  }
  const mutate = () => {
    const s = readDemo();
    s.identity = demoIdentity(demoRole);
    const next = applyCommand(s, command);
    try {
      localStorage.setItem(demoKey, JSON.stringify(next));
    } catch {
      throw new Error(
        "Seu aparelho está sem espaço para salvar. Libere espaço e tente novamente.",
      );
    }
  };
  if (navigator.locks) await navigator.locks.request(demoKey, mutate);
  else mutate();
}
export function subscribe(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === demoKey) refresh();
  };
  window.addEventListener("storage", onStorage);
  // Only a shop revision is broadcast. No appointment or customer data is public.
  const channel = supabase
    ?.channel(`shop:${slug}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "shops",
        filter: `slug=eq.${slug}`,
      },
      refresh,
    )
    .subscribe();
  return () => {
    window.removeEventListener("storage", onStorage);
    if (channel) void supabase?.removeChannel(channel);
  };
}
