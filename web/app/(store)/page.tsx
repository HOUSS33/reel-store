import StoreBrowser from "@/components/StoreBrowser";
import { getCategories, getProducts } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [products, categories] = await Promise.all([getProducts(), getCategories()]);
  return (
    <>
      <section className="py-14 md:py-20">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink-muted">As seen on our Shorts</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold leading-[1.1] tracking-tight md:text-5xl">
          Useful things, simply delivered.
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink-muted">
          Every product here was featured in one of our videos. Order in a minute, pay on delivery.
        </p>
      </section>
      {products === null ? (
        <div className="rounded-2xl border border-line bg-paper p-8 text-sm text-ink-muted">
          The store is temporarily unavailable. Please try again in a moment.
        </div>
      ) : (
        <StoreBrowser products={products} categories={categories ?? []} />
      )}
    </>
  );
}
