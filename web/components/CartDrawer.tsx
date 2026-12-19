"use client";

import Link from "next/link";
import { formatPrice, mediaUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";

export default function CartDrawer() {
  const { items, open, setOpen, setQty, remove, subtotal } = useCart();

  return (
    <div className={`fixed inset-0 z-40 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <div
        onClick={() => setOpen(false)}
        className={`absolute inset-0 bg-black/20 transition-opacity ${open ? "opacity-100" : "opacity-0"}`}
      />
      <aside
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-xl transition-transform duration-300 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-line px-5">
          <h2 className="text-base font-semibold">Your cart</h2>
          <button onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-paper">
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <p className="py-16 text-center text-sm text-ink-muted">Your cart is empty.</p>
          ) : (
            <ul className="divide-y divide-line">
              {items.map((i) => (
                <li key={i.product_id} className="flex gap-4 py-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(i.image_url)} alt="" className="h-20 w-16 rounded-lg bg-paper object-cover" />
                  <div className="flex flex-1 flex-col">
                    <Link href={`/product/${i.slug}`} onClick={() => setOpen(false)} className="text-sm font-medium hover:underline">
                      {i.name}
                    </Link>
                    <span className="mt-0.5 text-sm text-ink-muted">{formatPrice(i.price)}</span>
                    <div className="mt-auto flex items-center justify-between">
                      <div className="flex items-center rounded-lg border border-line">
                        <button className="px-2.5 py-1 text-sm" onClick={() => setQty(i.product_id, i.quantity - 1)}>
                          -
                        </button>
                        <span className="w-8 text-center text-sm tabular-nums">{i.quantity}</span>
                        <button className="px-2.5 py-1 text-sm" onClick={() => setQty(i.product_id, i.quantity + 1)}>
                          +
                        </button>
                      </div>
                      <button onClick={() => remove(i.product_id)} className="text-xs text-ink-muted hover:text-ink">
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-line px-5 py-5">
          <div className="mb-4 flex items-center justify-between text-sm">
            <span className="text-ink-muted">Subtotal</span>
            <span className="font-semibold tabular-nums">{formatPrice(subtotal)}</span>
          </div>
          <Link
            href="/checkout"
            onClick={() => setOpen(false)}
            className={`btn-primary w-full ${items.length === 0 ? "pointer-events-none opacity-50" : ""}`}
          >
            Checkout
          </Link>
        </div>
      </aside>
    </div>
  );
}
