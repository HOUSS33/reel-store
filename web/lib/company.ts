import { STORE_NAME } from "./api";

/**
 * Business details shown on the legal pages, contact page and footer.
 * Set them as NEXT_PUBLIC_* variables on the `web` service (baked in at build time).
 * Anything unset shows a [bracketed placeholder] so it is obvious what is missing.
 */
const v = (x: string | undefined, fallback: string) => (x && x.trim()) || fallback;

export const company = {
  storeName: STORE_NAME,
  legalName: v(process.env.NEXT_PUBLIC_COMPANY_LEGAL_NAME, "[Company legal name] Ltd"),
  number: v(process.env.NEXT_PUBLIC_COMPANY_NUMBER, "[Company number]"),
  address: v(process.env.NEXT_PUBLIC_COMPANY_ADDRESS, "[Registered office address]"),
  jurisdiction: v(process.env.NEXT_PUBLIC_COMPANY_JURISDICTION, "England and Wales"),
  email: v(process.env.NEXT_PUBLIC_CONTACT_EMAIL, "support@yourdomain.com"),
  phone: v(process.env.NEXT_PUBLIC_CONTACT_PHONE, ""),
  responseTime: v(process.env.NEXT_PUBLIC_RESPONSE_TIME, "within 1 business day"),
  returnDays: Number(process.env.NEXT_PUBLIC_RETURN_DAYS || 30),
  processingTime: v(process.env.NEXT_PUBLIC_PROCESSING_TIME, "1 to 2 business days"),
  deliveryTime: v(process.env.NEXT_PUBLIC_DELIVERY_TIME, "3 to 5 business days"),
  shipsTo: v(process.env.NEXT_PUBLIC_SHIPS_TO, "the United Kingdom"),
  shippingCost: v(process.env.NEXT_PUBLIC_SHIPPING_COST, "free on all orders"),
  lastUpdated: v(process.env.NEXT_PUBLIC_POLICIES_UPDATED, "19 December 2026"),
};

export const POLICY_LINKS = [
  { href: "/refund-policy", label: "Refund & Returns" },
  { href: "/shipping-policy", label: "Shipping & Delivery" },
  { href: "/privacy-policy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/contact", label: "Contact Us" },
];
