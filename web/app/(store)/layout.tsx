import Link from "next/link";
import Header from "@/components/Header";
import CartDrawer from "@/components/CartDrawer";
import { company, POLICY_LINKS } from "@/lib/company";
import { Logo } from "@/components/Logo";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <CartDrawer />
      <main className="mx-auto max-w-6xl px-5 pb-24">{children}</main>
      <footer className="border-t border-line bg-paper">
        <div className="mx-auto max-w-6xl px-5 py-10">
          <div className="flex flex-col gap-6 md:flex-row md:justify-between">
            <div className="max-w-sm">
              <Logo size={26} />
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                Questions? <a href={`mailto:${company.email}`} className="underline">{company.email}</a>
              </p>
            </div>
            <nav className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm sm:grid-cols-3">
              {POLICY_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="text-ink-muted hover:text-ink">{l.label}</Link>
              ))}
            </nav>
          </div>
          <p className="mt-8 border-t border-line pt-6 text-xs leading-relaxed text-ink-muted">
            &copy; {new Date().getFullYear()} {company.legalName}. Registered in {company.jurisdiction}, company number{" "}
            {company.number}. Registered office: {company.address}.
          </p>
        </div>
      </footer>
    </>
  );
}
