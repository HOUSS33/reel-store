import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { company } from "@/lib/company";
import { CURRENCY } from "@/lib/api";

export const metadata: Metadata = { title: "Terms of Service" };

export default function Terms() {
  const c = company;
  return (
    <LegalPage
      title="Terms of Service"
      current="/terms"
      intro={`These terms apply to your use of this website and to any order you place with ${c.storeName}. Please read them before ordering.`}
    >
      <h2>1. About us</h2>
      <p>
        This website is operated by <strong>{c.legalName}</strong>, registered in {c.jurisdiction}, company number {c.number},
        registered office {c.address}. Email: <a href={`mailto:${c.email}`}>{c.email}</a>.
      </p>

      <h2>2. Products and prices</h2>
      <p>
        All prices are shown in {CURRENCY} and include VAT where applicable. Delivery is {c.shippingCost}. Product images
        and videos are for illustration; small differences in colour or packaging may occur. If we discover a pricing error
        after you order, we will contact you and you can choose to continue at the correct price or cancel for a full refund.
      </p>

      <h2>3. Placing an order</h2>
      <p>
        When you place an order you receive an order number on screen. Your order is an offer to buy; a contract is formed
        when we confirm and dispatch your order. We may decline an order, for example if an item is out of stock or we
        suspect fraud, and we will refund any payment in full.
      </p>

      <h2>4. Payment</h2>
      <p>
        You can pay using the methods shown at checkout. Payment must be made in full before or on delivery as stated for
        the method you choose.
      </p>

      <h2>5. Delivery</h2>
      <p>
        Delivery times and areas are set out in our <Link href="/shipping-policy">Shipping &amp; Delivery Policy</Link>.
        Ownership and responsibility for the goods pass to you on delivery.
      </p>

      <h2>6. Cancellations, returns and refunds</h2>
      <p>
        You can return items within {c.returnDays} days of delivery. Full details are in our{" "}
        <Link href="/refund-policy">Refund &amp; Returns Policy</Link>. Nothing in these terms affects your statutory rights
        under the Consumer Rights Act 2015 or the Consumer Contracts Regulations 2013.
      </p>

      <h2>7. Our liability</h2>
      <p>
        We are responsible for loss or damage you suffer that is a foreseeable result of us breaking these terms. We do not
        exclude or limit our liability where it would be unlawful to do so, including for death or personal injury caused by
        our negligence, for fraud, or for breach of your statutory consumer rights. We supply products for domestic and
        private use only and are not liable for business losses.
      </p>

      <h2>8. Using this website</h2>
      <p>
        You may use this website for personal, non-commercial shopping. You must not misuse it, attempt to gain unauthorised
        access to it, or copy its content without our permission. Content on this site, including text, images and videos,
        belongs to us or our licensors.
      </p>

      <h2>9. Your personal data</h2>
      <p>
        We use your personal data as described in our <Link href="/privacy-policy">Privacy Policy</Link>.
      </p>

      <h2>10. Governing law and disputes</h2>
      <p>
        These terms are governed by the law of England and Wales. If you live in Scotland or Northern Ireland, you can also
        bring proceedings in your local courts. If you have a complaint, please email us first and we will do our best to
        resolve it.
      </p>

      <h2>11. Changes</h2>
      <p>
        We may update these terms from time to time. The version that applies to your order is the one shown on this page
        when you placed it.
      </p>
    </LegalPage>
  );
}
