"use client";

import { useEffect, useState } from "react";
import { adminFetch } from "@/lib/admin";
import { mediaUrl, type Product } from "@/lib/api";

type Draft = Pick<Product, "name" | "short_description" | "price" | "category" | "is_active">;

export default function ProductsTab() {
  const [products, setProducts] = useState<Product[]>([]);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [status, setStatus] = useState<Record<number, string>>({});

  async function load() {
    const list = await adminFetch<Product[]>("/api/admin/products");
    setProducts(list);
    setDrafts(Object.fromEntries(list.map((p) => [p.id, { name: p.name, short_description: p.short_description, price: p.price, category: p.category, is_active: p.is_active }])));
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const set = (id: number, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));

  async function save(id: number, override?: Partial<Draft>) {
    setStatus((s) => ({ ...s, [id]: "Saving..." }));
    try {
      const body = { ...drafts[id], ...override };
      const updated = await adminFetch<Product>(`/api/products/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      setProducts((ps) => ps.map((p) => (p.id === id ? updated : p)));
      set(id, { ...body, category: updated.category });
      setStatus((s) => ({ ...s, [id]: "Saved" }));
    } catch (e) {
      setStatus((s) => ({ ...s, [id]: e instanceof Error ? e.message : "Failed" }));
    }
  }

  if (products.length === 0) return <div className="card p-12 text-center text-sm text-ink-muted">Products appear here once a job finishes processing.</div>;

  return (
    <div className="space-y-3">
      {products.map((p) => {
        const d = drafts[p.id];
        if (!d) return null;
        return (
          <div key={p.id} className="card grid gap-4 p-4 md:grid-cols-[72px_1fr_120px_140px_auto]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(p.image_url)} alt="" className="h-24 w-[72px] rounded-lg bg-paper object-cover" />
            <div className="space-y-2">
              <input className="input py-2 font-medium" value={d.name} onChange={(e) => set(p.id, { name: e.target.value })} />
              <textarea className="input min-h-[60px] py-2" value={d.short_description} onChange={(e) => set(p.id, { short_description: e.target.value })} />
              <a href={`/product/${p.slug}`} target="_blank" className="text-xs text-ink-muted hover:underline">/product/{p.slug}</a>
            </div>
            <div>
              <label className="label">Price</label>
              <input className="input py-2" type="number" step="0.01" min="0.01" value={d.price} onChange={(e) => set(p.id, { price: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Category</label>
              <input className="input py-2" value={d.category} onChange={(e) => set(p.id, { category: e.target.value })} />
            </div>
            <div className="flex flex-col items-end gap-2">
              <button
                onClick={() => {
                  set(p.id, { is_active: !d.is_active });
                  save(p.id, { is_active: !d.is_active });
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${d.is_active ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-line bg-paper text-ink-muted"}`}
              >
                {d.is_active ? "Active" : "Hidden"}
              </button>
              <button className="btn-primary btn-sm" onClick={() => save(p.id)}>Save</button>
              <span className="text-xs text-ink-muted">{status[p.id]}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
