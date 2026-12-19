import Link from "next/link";
import { formatPrice, mediaUrl, type Product } from "@/lib/api";

export default function ProductCard({ p }: { p: Product }) {
  return (
    <Link href={`/product/${p.slug}`} className="group flex flex-col">
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-line bg-paper">
        {p.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl(p.image_url)}
            alt={p.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : null}
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium capitalize text-ink-soft">
          {p.category}
        </span>
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug">{p.name}</h3>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{formatPrice(p.price)}</span>
      </div>
      <span className="mt-2 text-xs font-medium text-ink-muted group-hover:text-ink">View product</span>
    </Link>
  );
}
