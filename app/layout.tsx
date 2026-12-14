import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono, Instrument_Serif } from 'next/font/google'
import "./globals.css"
import { Footer } from "@/components/footer"
import type React from "react"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/toaster"
import { MotionProvider } from "@/components/motion-provider"

// Type system: Geist carries the UI and body copy, Geist Mono the small
// numeric/label details, and Instrument Serif (italic) is reserved for the
// accent words in display headlines — the editorial note in the brand.
const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" })
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" })
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
})

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%238b7cff'/%3E%3Cstop offset='1' stop-color='%235b4bf0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='9' fill='url(%23g)'/%3E%3Cpath d='M11 23.5V8.5h6.2a4.9 4.9 0 0 1 0 9.8H11' fill='none' stroke='white' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M15.5 21.2l2.4 2.4 4.6-4.9' fill='none' stroke='%23ffe066' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"

export const metadata: Metadata = {
  metadataBase: new URL("https://www.plagiacheck.online"),
  title: "Plagiacheck",
  description: "Write confidently with Plagiacheck's AI-powered writing assistant",
  applicationName: "Plagiacheck",
  icons: {
    icon: [{ url: FAVICON, type: "image/svg+xml" }],
    shortcut: FAVICON,
    apple: FAVICON,
  },
}

// Matches what Next.js emits by default, stated explicitly so the intent is
// recorded: `maximumScale` / `userScalable` are deliberately left alone.
// Pinning the scale is the usual shortcut for stopping iOS Safari's zoom on
// input focus, but iOS ignores it for pinch-zoom while Android honours it and
// really does block zooming — a WCAG 2.2 SC 1.4.4 failure. That zoom is
// instead handled at the source, by keeping every focusable control at 16px on
// touch devices (see the focus-zoom guard in app/globals.css).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0b10" },
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} font-sans antialiased bg-background text-foreground flex flex-col min-h-screen`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <MotionProvider>
            <main className="flex-grow">{children}</main>
            <Footer />
            <Toaster />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}