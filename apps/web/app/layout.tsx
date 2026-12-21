import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, Tiny5 } from 'next/font/google';
import { Providers } from '@/components/Providers';
import './globals.css';

const sans = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument-sans',
  display: 'swap',
});
/** Headings, buttons and window titles. A pixel face whose 5 and 8 can't be mistaken for S and B. */
const pixel = Tiny5({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-tiny5',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'StudyFocus', template: '%s · StudyFocus' },
  description: 'Block distracting sites while you study. Spend what you earn on a small village.',
};

export const viewport: Viewport = {
  themeColor: '#fdf6e1',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // The software keyboard shrinks the layout on Android too, so dvh layouts react as on iOS.
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The extension marks <html> with data-studyfocus-ext before React hydrates.
    <html lang="en" className={`${sans.variable} ${pixel.variable}`} suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
