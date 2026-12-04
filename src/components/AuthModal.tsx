import { useRef, useState } from "react";
import { supabase } from "../lib/repository";
import { Field, Modal } from "./ui";
export function AuthModal({
  onClose,
  recovery = false,
}: {
  onClose: () => void;
  recovery?: boolean;
}) {
  const [mode, setMode] = useState<"login" | "signup" | "reset" | "password">(
    recovery ? "password" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "login") {
        const result = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (result.error) throw result.error;
        onClose();
      }
      if (mode === "signup") {
        const result = await supabase.auth.signUp({
          email,
          password,
          options: { data: { name }, emailRedirectTo: location.origin },
        });
        if (result.error) throw result.error;
        if (result.data.session) onClose();
        else
          setMessage("Confira seu e-mail e confirme o cadastro para entrar.");
      }
      if (mode === "reset") {
        const result = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: location.origin,
        });
        if (result.error) throw result.error;
        setMessage(
          "Se houver uma conta com este e-mail, você receberá um link para criar uma nova senha.",
        );
      }
      if (mode === "password") {
        const result = await supabase.auth.updateUser({ password });
        if (result.error) throw result.error;
        onClose();
      }
    } catch (e) {
      const msg = (e as Error).message;
      setError(
        /Invalid login/.test(msg)
          ? "E-mail ou senha incorretos. Confira os dados e tente de novo."
          : /Email not confirmed/.test(msg)
            ? "Confirme seu e-mail antes de entrar."
            : /rate limit/i.test(msg)
              ? "Muitas tentativas em pouco tempo. Aguarde alguns minutos."
              : "Não foi possível continuar. Verifique sua conexão e os dados informados.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        mode === "signup"
          ? "Crie sua conta"
          : mode === "reset"
            ? "Recuperar senha"
            : mode === "password"
              ? "Escolha sua nova senha"
              : "Bom te ver por aqui"
      }
      subtitle="Seus horários organizados, em qualquer lugar."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          {mode === "signup" && (
            <Field label="Seu nome">
              <input
                required
                autoComplete="name"
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          {mode !== "password" && (
            <Field label="E-mail">
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          )}
          {mode !== "reset" && (
            <Field
              label="Senha"
              hint={
                mode !== "login" ? "Use pelo menos 8 caracteres." : undefined
              }
            >
              <input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "login" ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="notice success">
              {message}
            </p>
          )}
          <button
            disabled={busy || !navigator.onLine}
            className="button primary full"
          >
            {busy
              ? "Aguarde…"
              : mode === "login"
                ? "Entrar"
                : mode === "signup"
                  ? "Criar conta"
                  : mode === "password"
                    ? "Salvar nova senha"
                    : "Enviar link de recuperação"}
          </button>
          {mode !== "password" && (
            <div className="auth-links">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "signup" ? "login" : "signup");
                  setError("");
                  setMessage("");
                }}
              >
                {mode === "signup"
                  ? "Já tenho uma conta"
                  : "Ainda não tenho conta"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "reset" ? "login" : "reset");
                  setError("");
                  setMessage("");
                }}
              >
                {mode === "reset"
                  ? "Voltar para entrar"
                  : "Esqueci minha senha"}
              </button>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
