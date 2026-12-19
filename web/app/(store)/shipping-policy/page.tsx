import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { company } from "@/lib/company";

export const metadata: Metadata = { title: "Shipping & Delivery Policy" };

export default function ShippingPolicy() {
  const c = company;
  return (
    <LegalPage title="Shipping & Delivery Policy" current="/shipping-policy">
      <div className="not-prose mb-8 grid gap-3 sm:grid-cols-3">
        {[
          ["Processing", c.processingTime],
          ["Delivery", c.deliveryTime],
          ["Shipping cost", c.shippingCost],
        ].map(([k, val]) => (
          <div key={k} className="card p-4">
            <p className="text-xs text-ink-muted">{k}</p>
            <p className="mt-1 text-sm font-medium capitalize">{val}</p>
          </div>
        ))}
      </div>

      <h2>Where we deliver</h2>
      <p>We currently deliver to {c.shipsTo}. If your address is outside this area, please contact us before ordering.</p>

      <h2>Processing time</h2>
      <p>
        Orders are prepared and dispatched within {c.processingTime} of being placed (Monday to Friday, excluding bank
        holidays). We contact you to confirm your order before dispatch.
      </p>

      <h2>Delivery time and cost</h2>
      <p>
        Once dispatched, orders usually arrive within {c.deliveryTime}. Delivery is {c.shippingCost}. The total you see at
        checkout is the total you pay; there are no extra charges on delivery.
      </p>

      <h2>Tracking</h2>
      <p>When your order ships, we send the tracking details to the email address you gave at checkout.</p>

      <h2>Delays, wrong addresses and failed deliveries</h2>
      <p>
        Delivery times are estimates and can occasionally be affected by courier delays. If your order hasn&apos;t arrived
        within 10 business days of dispatch, email us and we will chase it or send a replacement. Please check your address
        carefully at checkout; if a parcel is returned to us because of an incorrect address or failed delivery attempts, we
        will contact you to arrange redelivery.
      </p>

      <h2>Lost or damaged parcels</h2>
      <p>
        Items are our responsibility until they are delivered to you. If a parcel is lost or arrives damaged, contact us and
        we will send a replacement or refund you in full. See our <Link href="/refund-policy">Refund &amp; Returns Policy</Link>.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about delivery: <a href={`mailto:${c.email}`}>{c.email}</a>.
      </p>
    </LegalPage>
  );
}
