"use client";

import { useState } from "react";
import type { Product } from "@/lib/api";
import { useCart } from "@/lib/cart";

export default function AddToCart({ product }: { product: Product }) {
  const { add } = useCart();
  const [qty, setQty] = useState(1);

  return (
    <div className="flex gap-3">
      <div className="flex items-center rounded-lg border border-line">
        <button className="px-3.5 py-2.5 text-sm" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease">
          -
        </button>
        <span className="w-10 text-center text-sm tabular-nums">{qty}</span>
        <button className="px-3.5 py-2.5 text-sm" onClick={() => setQty((q) => Math.min(99, q + 1))} aria-label="Increase">
          +
        </button>
      </div>
      <button className="btn-primary flex-1" onClick={() => add(product, qty)}>
        Add to cart
      </button>
    </div>
  );
}
