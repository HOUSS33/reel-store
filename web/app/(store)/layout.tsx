import Header from "@/components/Header";
import CartDrawer from "@/components/CartDrawer";
import { STORE_NAME } from "@/lib/api";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <CartDrawer />
      <main className="mx-auto max-w-6xl px-5 pb-24">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-8 text-xs text-ink-muted sm:flex-row sm:justify-between">
          <span>&copy; {new Date().getFullYear()} {STORE_NAME}</span>
          <span>Cash on delivery available</span>
        </div>
      </footer>
    </>
  );
}
