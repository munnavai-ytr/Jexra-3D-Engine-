import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ShapeBox — 3D Creator',
  description: 'A clean, mobile-first 3D scene creator built with Three.js.',
  openGraph: {
    title: 'ShapeBox — 3D Creator',
    description: 'A clean, mobile-first 3D scene creator built with Three.js.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ShapeBox — 3D Creator',
    description: 'A clean, mobile-first 3D scene creator built with Three.js.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased min-h-dvh bg-white text-slate-900" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
