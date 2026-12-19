import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { company } from "@/lib/company";

export const metadata: Metadata = { title: "Refund & Returns Policy" };

export default function RefundPolicy() {
  const c = company;
  return (
    <LegalPage
      title="Refund & Returns Policy"
      current="/refund-policy"
      intro={`We want you to be happy with your order. If you're not, you can return it within ${c.returnDays} days of delivery for a full refund of the item price.`}
    >
      <h2>Your right to cancel</h2>
      <p>
        Under the Consumer Contracts Regulations 2013 you can cancel an online order within 14 days of receiving it,
        without giving a reason. We extend this to <strong>{c.returnDays} days from the day you receive your order</strong>.
      </p>

      <h2>How to return an item</h2>
      <ol>
        <li>
          Email <a href={`mailto:${c.email}`}>{c.email}</a> with your order number and the item(s) you want to return.
        </li>
        <li>We reply {c.responseTime} with the return address and instructions.</li>
        <li>Send the item back within 14 days of telling us you want to return it.</li>
      </ol>

      <h2>Condition of returns</h2>
      <p>
        Items should be unused and returned in their original packaging where possible. You may handle an item as you
        would in a shop to check it. If an item has been used beyond that, we may reduce the refund to reflect the loss in value.
      </p>
      <p>Items sealed for health or hygiene reasons cannot be returned once the seal has been broken, unless they are faulty.</p>

      <h2>Return shipping costs</h2>
      <p>
        If you change your mind, you pay the cost of sending the item back. If the item is faulty, damaged or not what you
        ordered, we cover the return cost in full.
      </p>

      <h2>Faulty or damaged items</h2>
      <p>
        Your statutory rights under the Consumer Rights Act 2015 are not affected. If an item is faulty, you can reject it
        within 30 days of delivery for a full refund, or ask for a repair or replacement after that. If your order arrives
        damaged, please email us within 48 hours with photos so we can sort it out quickly.
      </p>

      <h2>Refunds</h2>
      <p>
        We refund you within 14 days of receiving the returned item (or proof that you sent it, whichever is earlier).
        Refunds go back to the original payment method. For cash on delivery orders we refund by bank transfer to an account
        in your name. If you return the whole order within the cancellation period, we also refund the standard delivery cost.
      </p>

      <h2>Questions</h2>
      <p>
        Email <a href={`mailto:${c.email}`}>{c.email}</a> or see our <Link href="/contact">contact page</Link>.
      </p>
    </LegalPage>
  );
}
