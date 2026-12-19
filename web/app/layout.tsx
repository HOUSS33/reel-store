import type { Metadata } from "next";
import "@fontsource/space-grotesk/600.css";
import "./globals.css";
import { CartProvider } from "@/lib/cart";
import { STORE_NAME } from "@/lib/api";

export const metadata: Metadata = {
  title: { default: STORE_NAME, template: `%s | ${STORE_NAME}` },
  description: "Products from our Shorts, delivered to your door.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <CartProvider>{children}</CartProvider>
      </body>
    </html>
  );
}
