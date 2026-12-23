import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Check your page | AuditCraft AI",
  description:
    "Paste a page and see what to fix. It is checked in your browser and never uploaded.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
