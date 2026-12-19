"use client";

import Link from "next/link";
import { useState } from "react";
import { API_URL, apiError, formatPrice, mediaUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";

type Done = { id: number; total_amount: number; email: string | null };

export default function CheckoutPage() {
  const { items, subtotal, clear } = useCart();
  const [form, setForm] = useState({ customer_name: "", email: "", phone: "", address: "", city: "", payment_method: "COD" });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })) }),
      });
      if (!res.ok) throw new Error(await apiError(res));
      setDone(await res.json());
      clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-ink text-white">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m5 12 5 5L20 7" /></svg>
        </div>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Order received</h1>
        <p className="mt-3 text-sm text-ink-muted">
          Order #{done.id}, total {formatPrice(done.total_amount)}. We will contact you to confirm, and email tracking details{done.email ? ` to ${done.email}` : ""} when it ships.
        </p>
        <Link href="/" className="btn-ghost mt-8">Continue shopping</Link>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-24 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Your cart is empty</h1>
        <Link href="/" className="btn-primary mt-6">Browse products</Link>
      </div>
    );
  }

  return (
    <div className="grid gap-12 pt-10 md:grid-cols-[1fr_380px]">
      <form onSubmit={submit} className="space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight">Checkout</h1>
        <div><label className="label">Full name</label><input required minLength={2} autoComplete="name" className="input" value={form.customer_name} onChange={set("customer_name")} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Email</label><input required type="email" autoComplete="email" className="input" value={form.email} onChange={set("email")} /></div>
          <div><label className="label">Phone</label><input required minLength={6} type="tel" autoComplete="tel" className="input" value={form.phone} onChange={set("phone")} /></div>
        </div>
        <div><label className="label">Address</label><input required minLength={4} className="input" value={form.address} onChange={set("address")} /></div>
        <div><label className="label">City</label><input required minLength={2} className="input" value={form.city} onChange={set("city")} /></div>
        <fieldset>
          <legend className="label">Payment</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { v: "COD", t: "Cash on delivery", d: "Pay when you receive it" },
              { v: "MOCK_CARD", t: "Card (demo)", d: "Simulated, no card is charged" },
            ].map((o) => (
              <label key={o.v} className={`cursor-pointer rounded-xl border p-4 transition ${form.payment_method === o.v ? "border-ink" : "border-line"}`}>
                <input type="radio" name="pm" value={o.v} checked={form.payment_method === o.v} onChange={set("payment_method")} className="sr-only" />
                <span className="block text-sm font-medium">{o.t}</span>
                <span className="block text-xs text-ink-muted">{o.d}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-soft">
          <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-black" />
          <span>
            I agree to the <Link href="/terms" className="underline" target="_blank">Terms of Service</Link> and have read the{" "}
            <Link href="/refund-policy" className="underline" target="_blank">Refund Policy</Link> and{" "}
            <Link href="/privacy-policy" className="underline" target="_blank">Privacy Policy</Link>.
          </span>
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button disabled={busy || !agreed} className="btn-primary w-full py-3">{busy ? "Placing order..." : `Place order, ${formatPrice(subtotal)}`}</button>
      </form>

      <aside className="card h-fit p-5">
        <h2 className="text-sm font-semibold">Summary</h2>
        <ul className="mt-4 space-y-3">
          {items.map((i) => (
            <li key={i.product_id} className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(i.image_url)} alt="" className="h-14 w-11 rounded-md bg-paper object-cover" />
              <div className="flex-1 text-sm">
                <p className="line-clamp-1 font-medium">{i.name}</p>
                <p className="text-ink-muted">Qty {i.quantity}</p>
              </div>
              <span className="text-sm tabular-nums">{formatPrice(i.price * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-between border-t border-line pt-4 text-sm">
          <span className="text-ink-muted">Total</span>
          <span className="font-semibold tabular-nums">{formatPrice(subtotal)}</span>
        </div>
      </aside>
    </div>
  );
}
