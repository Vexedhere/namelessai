import type { Metadata, Viewport } from "next";
import "../src/index.css";

export const metadata: Metadata = {
  title: "NamelessAI by Nameless Labs",
  description: "A premium AI operating workspace for chat, agents, voice, documents, and connected tools.",
  applicationName: "NamelessAI",
  icons: { icon: "/favicon.ico" }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#09090b"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
