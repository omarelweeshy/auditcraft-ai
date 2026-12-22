import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "AuditCraft AI",
  description: "Checks a website, lists what to fix and builds a proposal.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
