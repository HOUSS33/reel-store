import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { company } from "@/lib/company";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPolicy() {
  const c = company;
  return (
    <LegalPage
      title="Privacy Policy"
      current="/privacy-policy"
      intro="This policy explains what personal data we collect when you use this website or place an order, why we collect it, and your rights under UK data protection law (UK GDPR and the Data Protection Act 2018)."
    >
      <h2>Who we are</h2>
      <p>
        {c.storeName} is operated by <strong>{c.legalName}</strong>, a company registered in {c.jurisdiction} under company
        number {c.number}, with its registered office at {c.address}. We are the data controller for your personal data.
        Contact: <a href={`mailto:${c.email}`}>{c.email}</a>.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Order details:</strong> your name, email address, phone number, delivery address, the items you order and the order total.</li>
        <li><strong>Messages:</strong> anything you send us by email, for example about an order or a return.</li>
        <li><strong>Technical data:</strong> our hosting provider keeps short-term server logs (such as IP address, browser type and the pages requested) for security and to keep the site running.</li>
        <li><strong>Your basket:</strong> stored only in your own browser (local storage) so it is still there when you come back. We do not use advertising or analytics cookies.</li>
      </ul>
      <p>
        Product pages may embed videos from YouTube in privacy-enhanced mode. YouTube (Google) may set cookies or collect data
        when you play a video, under Google&apos;s own privacy policy.
      </p>

      <h2>Why we use it and our legal basis</h2>
      <ul>
        <li><strong>To process and deliver your order and handle returns</strong> (performance of a contract).</li>
        <li><strong>To keep accounting and tax records</strong> (legal obligation).</li>
        <li><strong>To prevent fraud, keep the website secure and answer your questions</strong> (our legitimate interests).</li>
      </ul>
      <p>We do not sell your personal data, and we do not send marketing emails unless you have asked us to.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li>Our website hosting provider, which stores the site and its database. Their servers may be located outside the UK; where they are, we rely on recognised safeguards such as the UK International Data Transfer Addendum.</li>
        <li>Delivery couriers, who receive your name, address and phone number to deliver your order.</li>
        <li>Payment providers, when you pay by card (we never see or store your full card details).</li>
        <li>Authorities, where the law requires it.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        We keep order records for 6 years after the end of the financial year they relate to, as required for UK tax purposes.
        Emails about an order are kept for up to 2 years. Server logs are kept for a short period only.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to access, correct or delete your personal data, to restrict or object to how we use it, and to receive
        a copy in a portable format. Email <a href={`mailto:${c.email}`}>{c.email}</a> and we will reply within one month.
        If you are unhappy with how we handle your data, you can complain to the Information Commissioner&apos;s Office at{" "}
        <a href="https://ico.org.uk" target="_blank" rel="noreferrer">ico.org.uk</a>.
      </p>

      <h2>Security</h2>
      <p>The website is served over HTTPS and access to order data is restricted to authorised staff.</p>

      <h2>Children</h2>
      <p>This website is not intended for children under 16, and we do not knowingly collect their data.</p>

      <h2>Changes to this policy</h2>
      <p>If we change this policy, we will update the date at the top of this page.</p>
    </LegalPage>
  );
}
