import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, Instrument_Serif, Silkscreen } from 'next/font/google';
import { Providers } from '@/components/Providers';
import './globals.css';

const sans = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument-sans',
  display: 'swap',
});
const serif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
});
const pixel = Silkscreen({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-silkscreen',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'StudyFocus', template: '%s · StudyFocus' },
  description: 'Block distracting sites while you study. Spend what you earn on a small village.',
};

export const viewport: Viewport = {
  themeColor: '#f3eee4',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // The software keyboard shrinks the layout on Android too, so dvh layouts react as on iOS.
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${pixel.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
