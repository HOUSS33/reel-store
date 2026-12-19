"use client";

import Link from "next/link";
import { STORE_NAME } from "@/lib/api";
import { useCart } from "@/lib/cart";

export default function Header() {
  const { count, setOpen } = useCart();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-ink text-xs font-bold text-white">
            {STORE_NAME.charAt(0)}
          </span>
          <span className="text-[15px] font-semibold tracking-tight">{STORE_NAME}</span>
        </Link>
        <nav className="flex items-center gap-1">
          <Link href="/" className="rounded-md px-3 py-2 text-sm text-ink-muted hover:bg-paper hover:text-ink">
            Shop
          </Link>
          <button
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-paper"
            aria-label="Open cart"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 7h12l-1 13H7L6 7Z" />
              <path d="M9 7a3 3 0 0 1 6 0" />
            </svg>
            <span>Cart</span>
            <span className="min-w-[20px] rounded-full bg-ink px-1.5 py-0.5 text-center text-[11px] font-medium text-white">
              {count}
            </span>
          </button>
        </nav>
      </div>
    </header>
  );
}
