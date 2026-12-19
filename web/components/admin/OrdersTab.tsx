"use client";

import { useEffect, useState } from "react";
import { adminFetch, fmtInTz, type Order } from "@/lib/admin";
import { formatPrice } from "@/lib/api";

const STATUSES = ["NEW", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"];

export default function OrdersTab({ tz }: { tz: string }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");

  async function load() {
    try {
      setOrders(await adminFetch<Order[]>("/api/orders"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  async function setStatus(id: number, status: string) {
    try {
      const o = await adminFetch<Order>(`/api/orders/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setOrders((os) => os.map((x) => (x.id === id ? o : x)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  }

  const revenue = orders.filter((o) => o.status !== "CANCELLED").reduce((s, o) => s + o.total_amount, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Orders" value={String(orders.length)} />
        <Stat label="New" value={String(orders.filter((o) => o.status === "NEW").length)} />
        <Stat label="Delivered" value={String(orders.filter((o) => o.status === "DELIVERED").length)} />
        <Stat label="Revenue (excl. cancelled)" value={formatPrice(revenue)} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
              <th className="px-4 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Items</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-ink-muted">No orders yet.</td></tr>}
            {orders.map((o) => (
              <tr key={o.id} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium">#{o.id}</p>
                  <p className="text-xs text-ink-muted">{fmtInTz(o.created_at, tz)}</p>
                  <p className="text-xs text-ink-muted">{o.payment_method === "COD" ? "Cash on delivery" : "Card (demo)"}</p>
                </td>
                <td className="px-4 py-3">
                  <p>{o.customer_name}</p>
                  {o.email && <a href={`mailto:${o.email}`} className="block text-xs text-ink-muted hover:underline">{o.email}</a>}
                  <a href={`tel:${o.phone}`} className="text-xs text-ink-muted hover:underline">{o.phone}</a>
                  <p className="text-xs text-ink-muted">{o.address}, {o.city}</p>
                </td>
                <td className="px-4 py-3">
                  {o.items.map((i) => (
                    <p key={i.product_id} className="text-xs"><span className="tabular-nums">{i.quantity} x</span> {i.name}</p>
                  ))}
                </td>
                <td className="px-4 py-3 text-right font-medium tabular-nums">{formatPrice(o.total_amount)}</td>
                <td className="px-4 py-3">
                  <select className="input py-1.5" value={o.status} onChange={(e) => setStatus(o.id, e.target.value)}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
