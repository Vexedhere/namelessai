import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Michroma } from 'next/font/google';
import './globals.css';
import { THEME_BOOT_SCRIPT } from '@/lib/theme';
import { APP_VERSION_LABEL } from '@/lib/version';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });
// wide technical display face for the voice HUD (name, telemetry)
const hud = Michroma({ subsets: ['latin'], weight: '400', variable: '--font-hud', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL('https://app.namlesslabs.in.net'),
  title: 'NamelessAI | AI workspace by Nameless Labs',
  description: 'Think, research, code, analyse files, and work through multi-step tasks in one AI workspace. Explore chat, agent workflows, and built-in tools.',
  applicationName: 'NamelessAI',
  openGraph: {
    type: 'website',
    url: 'https://app.namlesslabs.in.net',
    siteName: 'NamelessAI',
    title: 'NamelessAI | AI workspace by Nameless Labs',
    description: 'An AI workspace for answers, research, coding, files, and multi-step tasks.',
  },
  twitter: {
    card: 'summary',
    title: 'NamelessAI | AI workspace by Nameless Labs',
    description: 'An AI workspace for answers, research, coding, files, and multi-step tasks.',
  },
};

export const viewport: Viewport = {
  themeColor: '#080614',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${hud.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased selection:bg-cyan-500/30 selection:text-cyan-100">{children}</body>
    </html>
  );
}
