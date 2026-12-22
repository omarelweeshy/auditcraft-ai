import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = {
  title: "AuditCraft AI | Demo",
  description:
    "Checks a website, lists what to fix and builds a proposal. Try it with sample data.",
  robots: { index: true, follow: true },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
