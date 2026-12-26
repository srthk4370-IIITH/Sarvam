import type { Metadata, Viewport } from "next";
import { Archivo, Geist, JetBrains_Mono, Newsreader, Noto_Serif_Devanagari } from "next/font/google";
import { PRODUCT_NAME } from "@/lib/brand";
import { Providers } from "@/components/Providers";
import "./globals.css";

// UI text
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
// Readouts, counters, labels
const mono = JetBrains_Mono({ variable: "--font-mono-face", subsets: ["latin"] });
// Book text
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});
// Indic book text (Devanagari) so Hindi/Marathi pages look right beside the Latin serif
const deva = Noto_Serif_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], preload: false });
// Wordmark and display headings: a wide grotesk (variable width axis, stretched in CSS)
const display = Archivo({ variable: "--font-display-face", subsets: ["latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: "Read any book in your language, spoiler-free. Built on Sarvam AI.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#07070a", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${mono.variable} ${newsreader.variable} ${display.variable} ${deva.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
