import type { Metadata } from "next";
import Link from "next/link";
import { company, POLICY_LINKS } from "@/lib/company";

export const metadata: Metadata = { title: "Contact Us" };

export default function Contact() {
  const c = company;
  return (
    <div className="mx-auto max-w-3xl pt-12">
      <h1 className="text-3xl font-semibold tracking-tight">Contact us</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
        Questions about an order, a return or a product? Email us and we&apos;ll get back to you {c.responseTime}.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <p className="label">Email</p>
          <a href={`mailto:${c.email}`} className="text-[15px] font-medium hover:underline">{c.email}</a>
          <p className="mt-1 text-xs text-ink-muted">Include your order number if you have one.</p>
        </div>
        {c.phone && (
          <div className="card p-5">
            <p className="label">Phone</p>
            <a href={`tel:${c.phone.replace(/\s+/g, "")}`} className="text-[15px] font-medium hover:underline">{c.phone}</a>
            <p className="mt-1 text-xs text-ink-muted">Monday to Friday, 9:00 to 17:00</p>
          </div>
        )}
      </div>

      <div className="card mt-4 p-5">
        <p className="label">Company details</p>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[180px_1fr]">
          <dt className="text-ink-muted">Legal name</dt>
          <dd className="font-medium">{c.legalName}</dd>
          <dt className="text-ink-muted">Company number</dt>
          <dd className="font-medium">{c.number}</dd>
          <dt className="text-ink-muted">Registered in</dt>
          <dd>{c.jurisdiction}</dd>
          <dt className="text-ink-muted">Registered office</dt>
          <dd>{c.address}</dd>
          <dt className="text-ink-muted">Trading as</dt>
          <dd>{c.storeName}</dd>
        </dl>
      </div>

      <div className="mt-10">
        <p className="label">Policies</p>
        <div className="flex flex-wrap gap-2">
          {POLICY_LINKS.filter((l) => l.href !== "/contact").map((l) => (
            <Link key={l.href} href={l.href} className="btn-ghost btn-sm">{l.label}</Link>
          ))}
        </div>
      </div>
    </div>
  );
}
