import Link from "next/link";
import { company, POLICY_LINKS } from "@/lib/company";

export default function LegalPage({
  title,
  intro,
  current,
  children,
}: {
  title: string;
  intro?: string;
  current: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-12 pt-12 md:grid-cols-[200px_1fr]">
      <nav className="hidden md:block">
        <ul className="sticky top-24 space-y-1 text-sm">
          {POLICY_LINKS.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className={`block rounded-md px-3 py-1.5 ${l.href === current ? "bg-paper font-medium text-ink" : "text-ink-muted hover:text-ink"}`}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <article className="legal max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-ink-muted">Last updated {company.lastUpdated}</p>
        {intro && <p className="mt-6 text-[15px] leading-relaxed text-ink-soft">{intro}</p>}
        <div className="mt-8">{children}</div>
      </article>
    </div>
  );
}
