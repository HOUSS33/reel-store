"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { adminFetch, AuthError, getToken, setToken, type Health, type Rules } from "@/lib/admin";
import { API_URL, STORE_NAME } from "@/lib/api";
import QueueTab from "@/components/admin/QueueTab";
import { LogoMark } from "@/components/Logo";
import ProductsTab from "@/components/admin/ProductsTab";
import OrdersTab from "@/components/admin/OrdersTab";
import RulesTab from "@/components/admin/RulesTab";

const TABS = ["Queue", "Products", "Orders", "Rules"] as const;
type Tab = (typeof TABS)[number];

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [tab, setTab] = useState<Tab>("Queue");
  const [health, setHealth] = useState<Health | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);

  const check = useCallback(async () => {
    if (!getToken()) return setAuthed(false);
    try {
      await adminFetch("/api/admin/ping");
      setAuthed(true);
    } catch (e) {
      setAuthed(false);
      if (!(e instanceof AuthError)) setLoginError(`Cannot reach API at ${API_URL}`);
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const loadMeta = useCallback(async () => {
    try {
      const [h, r] = await Promise.all([
        fetch(`${API_URL}/api/health`).then((x) => x.json() as Promise<Health>),
        adminFetch<Rules>("/api/rules"),
      ]);
      setHealth(h);
      setRules(r);
    } catch (e) {
      if (e instanceof AuthError) setAuthed(false);
    }
  }, []);

  useEffect(() => {
    if (authed) loadMeta();
  }, [authed, loadMeta]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setToken(tokenInput.trim());
    await check();
    if (getToken()) setLoginError((prev) => prev || "");
  }

  if (authed === null) return <div className="p-10 text-sm text-ink-muted">Loading...</div>;

  if (!authed) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper px-5">
        <form onSubmit={login} className="card w-full max-w-sm p-7">
          <LogoMark size={36} color="#111111" />
          <h1 className="mt-4 text-lg font-semibold tracking-tight">Admin</h1>
          <p className="mt-1 text-sm text-ink-muted">Enter the ADMIN_TOKEN set on the backend.</p>
          <input
            type="password"
            className="input mt-5"
            placeholder="Admin token"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            autoFocus
          />
          {(loginError || (getToken() && authed === false)) && (
            <p className="mt-3 text-sm text-red-600">{loginError || "Invalid token"}</p>
          )}
          <button className="btn-primary mt-5 w-full">Sign in</button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-5">
          <div className="flex items-center gap-6">
            <span className="flex items-center gap-2 text-sm font-semibold"><LogoMark size={22} color="#111111" /> Admin</span>
            <nav className="flex gap-1">
              {TABS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`rounded-md px-3 py-1.5 text-sm ${tab === t ? "bg-paper font-medium text-ink" : "text-ink-muted hover:text-ink"}`}
                >
                  {t}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            {health && (
              <div className="hidden items-center gap-2 text-xs md:flex">
                <Pill ok={!health.dry_run} label={health.dry_run ? "DRY RUN" : "LIVE"} warnWhenOk />
                <Pill ok={health.ffmpeg} label="FFmpeg" />
                <Pill ok={health.llm_providers[0] !== "fallback"} label={`LLM: ${health.llm_providers.join(", ")}`} />
                {!health.dry_run && <Pill ok={health.youtube.token_present} label="YouTube token" />}
              </div>
            )}
            <Link href="/" className="text-sm text-ink-muted hover:text-ink">Store</Link>
            <button
              onClick={() => {
                setToken("");
                setAuthed(false);
              }}
              className="text-sm text-ink-muted hover:text-ink"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">
        {tab === "Queue" && <QueueTab tz={rules?.timezone || "UTC"} onAuthLost={() => setAuthed(false)} />}
        {tab === "Products" && <ProductsTab />}
        {tab === "Orders" && <OrdersTab tz={rules?.timezone || "UTC"} />}
        {tab === "Rules" && rules && <RulesTab initial={rules} onSaved={setRules} />}
      </main>
    </div>
  );
}

function Pill({ ok, label, warnWhenOk }: { ok: boolean; label: string; warnWhenOk?: boolean }) {
  const cls = warnWhenOk
    ? ok
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : "bg-amber-50 text-amber-800 border-amber-200"
    : ok
      ? "bg-white text-ink-soft border-line"
      : "bg-red-50 text-red-700 border-red-200";
  return <span className={`rounded-full border px-2.5 py-1 font-medium ${cls}`}>{label}</span>;
}
