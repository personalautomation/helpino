import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SOURCE_LOCALE } from "@helpino/content-schema";

export const metadata: Metadata = {
  title: "Helpino",
  description: "Free help with your obligations in Portugal, step by step.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={SOURCE_LOCALE}>
      <body>{children}</body>
    </html>
  );
}
