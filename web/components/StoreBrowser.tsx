"use client";

import { useMemo, useState } from "react";
import type { Product } from "@/lib/api";
import ProductCard from "./ProductCard";

export default function StoreBrowser({ products, categories }: { products: Product[]; categories: string[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return products.filter(
      (p) =>
        (cat === "all" || p.category === cat) &&
        (!term || p.name.toLowerCase().includes(term) || p.short_description.toLowerCase().includes(term)),
    );
  }, [products, q, cat]);

  return (
    <>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {["all", ...categories].map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={`rounded-full border px-3.5 py-1.5 text-sm capitalize transition ${
                cat === c ? "border-ink bg-ink text-white" : "border-line text-ink-soft hover:border-ink-faint"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search products"
          className="input md:w-72"
          aria-label="Search products"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="mt-16 rounded-2xl border border-dashed border-line py-20 text-center text-sm text-ink-muted">
          {products.length === 0 ? "No products yet. Check back soon." : "Nothing matches your search."}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
          {filtered.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </>
  );
}
