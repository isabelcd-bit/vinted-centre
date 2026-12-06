"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/components/api";

function LoginInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api("/api/login", { method: "POST", json: { password: pw } });
      router.push(sp.get("next") || "/");
    } catch {
      setErr("Palavra-passe incorreta.");
    } finally { setBusy(false); }
  }

  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <form onSubmit={submit} className="card p-6 w-full max-w-sm space-y-4">
        <h1 className="serif text-2xl text-center">Command Centre</h1>
        <p className="text-sm text-taupe text-center">Introduz a palavra-passe.</p>
        <input type="password" className="input" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Palavra-passe" />
        {err && <p className="text-sm text-rust">{err}</p>}
        <button className="btn-primary w-full" disabled={busy || !pw}>{busy ? "Signing in…" : "Entrar"}</button>
      </form>
    </div>
  );
}

export default function Login() {
  return <Suspense><LoginInner /></Suspense>;
}
