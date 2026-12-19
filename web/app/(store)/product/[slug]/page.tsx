import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AddToCart from "@/components/AddToCart";
import { formatPrice, getProduct, isRealYoutubeId, mediaUrl } from "@/lib/api";
import { company } from "@/lib/company";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) return { title: "Product not found" };
  return {
    title: p.name,
    description: p.short_description.slice(0, 160),
    openGraph: { title: p.name, description: p.short_description, images: p.image_url ? [mediaUrl(p.image_url)] : [] },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) notFound();

  return (
    <div className="pt-8">
      <Link href="/" className="text-sm text-ink-muted hover:text-ink">
        &larr; Back to shop
      </Link>
      <div className="mt-6 grid gap-10 md:grid-cols-2 md:gap-14">
        <div className="space-y-4">
          <div className="aspect-[4/5] overflow-hidden rounded-2xl border border-line bg-paper">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.image_url && <img src={mediaUrl(p.image_url)} alt={p.name} className="h-full w-full object-cover" />}
          </div>
          {(isRealYoutubeId(p.youtube_video_id) || p.video_url) && (
            <div className="card p-4">
              <p className="label">Watch the short</p>
              <div className="mx-auto aspect-[9/16] max-h-[520px] overflow-hidden rounded-xl bg-black">
                {isRealYoutubeId(p.youtube_video_id) ? (
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${p.youtube_video_id}`}
                    title={p.name}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <video src={mediaUrl(p.video_url)} className="h-full w-full object-contain" controls muted playsInline loop preload="metadata" />
                )}
              </div>
            </div>
          )}
        </div>

        <div className="md:sticky md:top-24 md:self-start">
          <span className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">{p.category}</span>
          <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight">{p.name}</h1>
          <p className="mt-4 text-2xl font-semibold tabular-nums">{formatPrice(p.price)}</p>
          <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{p.short_description}</p>
          <div className="mt-8">
            <AddToCart product={p} />
          </div>
          <ul className="mt-8 space-y-2 border-t border-line pt-6 text-sm text-ink-muted">
            <li>Delivery in {company.deliveryTime}, {company.shippingCost}</li>
            <li>
              {company.returnDays}-day returns.{" "}
              <Link href="/refund-policy" className="underline underline-offset-2 hover:text-ink">Refund policy</Link>
            </li>
            <li>
              Questions? <a href={`mailto:${company.email}`} className="underline underline-offset-2 hover:text-ink">{company.email}</a>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
