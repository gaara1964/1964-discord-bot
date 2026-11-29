import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "1964 — Discord, under control",
  description: "One dashboard for your Discord community: moderation, economy, levels, tickets, and AI."
};

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
