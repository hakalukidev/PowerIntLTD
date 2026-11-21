import type { Metadata, Viewport } from 'next'
import { Inter, Noto_Sans_Bengali } from 'next/font/google'
import { ThemeProvider } from '@/components/theme-provider'
import { ServiceWorkerRegister } from '@/components/sw-register'
import { ERPProvider } from '@/lib/erp/provider'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
// Dealer names, notes, and addresses are often typed in Bangla.
const notoBengali = Noto_Sans_Bengali({ subsets: ['bengali'], variable: '--font-bengali', display: 'swap' })

export const metadata: Metadata = {
  title: 'Power International BD | ERP System',
  description: 'Enterprise Resource Planning System',
  icons: {
    icon: '/power-icon.png',
    shortcut: '/power-icon.png',
    apple: '/icons/apple-touch-icon.png',
  },
  // iPhone "Add to Home Screen" opens without the Safari bar. The web app manifest is src/app/manifest.ts.
  appleWebApp: {
    capable: true,
    title: 'Power ERP',
    statusBarStyle: 'default',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Phone users must be able to pinch-zoom any screen to read small details.
  maximumScale: 5,
  userScalable: true,
  // Lets the bottom navigation sit clear of the iPhone home indicator.
  viewportFit: 'cover',
  // Tints the phone browser's address bar in the brand green.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#10b981' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1117' },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${inter.variable} ${notoBengali.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <ERPProvider>{children}</ERPProvider>
        </ThemeProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  )
}
