import { useState } from "react";
import { KeyRound, LogIn, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { ROLE_LABEL } from "@/lib/permissions";

export default function Login() {
  const utils = trpc.useUtils();
  const options = trpc.auth.loginOptions.useQuery();
  const [selected, setSelected] = useState<any | null>(null);
  const [password, setPassword] = useState("");

  const login = trpc.auth.login.useMutation({
    onSuccess: () => {
      setPassword("");
      setSelected(null);
      utils.auth.me.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const submit = (account: any) => {
    if (account.hasPassword && password.trim().length === 0) {
      return toast.error("Enter the password");
    }
    login.mutate({ userId: account.id, password: account.hasPassword ? password : undefined });
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark">TA</div>
          <div>
            <div className="brand-name">Turning Agency</div>
            <div className="brand-sub">Financial OS</div>
          </div>
        </div>

        <h1>Who's using the app?</h1>
        <p className="login-hint">Pick your account. Each role only sees what it's meant to.</p>

        {options.isLoading ? (
          <p className="muted-line">Loading accounts…</p>
        ) : (options.data ?? []).length === 0 ? (
          <p className="muted-line">No accounts found yet.</p>
        ) : (
          <div className="login-list">
            {(options.data ?? []).map((a: any) => (
              <div key={a.id} className={`login-row ${selected?.id === a.id ? "login-row-active" : ""}`}>
                <button className="login-row-main" onClick={() => setSelected(selected?.id === a.id ? null : a)}>
                  <span className="login-avatar">{(a.name ?? "?").slice(0, 1).toUpperCase()}</span>
                  <span className="login-info">
                    <b>{a.name}</b>
                    <small>
                      {a.employeeCode ? `${a.employeeCode} · ${a.position ?? ""} · ` : ""}
                      {ROLE_LABEL[a.role as keyof typeof ROLE_LABEL] ?? a.role}
                    </small>
                  </span>
                  {a.hasPassword ? <KeyRound size={15} /> : <ShieldCheck size={15} />}
                </button>

                {selected?.id === a.id && (
                  <div className="login-expand">
                    {a.hasPassword ? (
                      <>
                        <input
                          type="password"
                          autoFocus
                          placeholder="Password"
                          value={password}
                          onChange={e => setPassword(e.target.value)}
                          onKeyDown={e => e.key === "Enter" && submit(a)}
                        />
                        <button className="primary-button" disabled={login.isPending} onClick={() => submit(a)}>
                          <LogIn size={15} /> Log in
                        </button>
                      </>
                    ) : (
                      <button className="primary-button full" disabled={login.isPending} onClick={() => submit(a)}>
                        <LogIn size={15} /> Continue as {a.name}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
