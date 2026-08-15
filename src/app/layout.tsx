import type { Metadata } from "next";
import "./globals.css";

export function generateMetadata(): Metadata {
  // Read process.env directly (not the validating env proxy): metadata is
  // evaluated during `next build`, where secrets are absent and the proxy would
  // abort. COMPANY_NAME always has a default, so this is safe.
  const companyName = process.env.COMPANY_NAME?.trim() || "Worklog";
  return {
    title: companyName,
    description: `${companyName} — internal timesheet and payroll-visibility tool.`,
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // The dark background and font stack are set at the document level in
  // globals.css so there is no flash of unstyled or light content on load.
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
