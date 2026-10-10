import type { Metadata, Viewport } from "next";
import { Anton, IBM_Plex_Mono, IBM_Plex_Sans_Thai, Kanit } from "next/font/google";
import "./globals.css";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
const kanit = Kanit({ weight: "700", subsets: ["latin", "thai"], variable: "--font-kanit", display: "swap" });
const plexMono = IBM_Plex_Mono({ weight: ["400", "500", "600"], subsets: ["latin"], variable: "--font-plex-mono", display: "swap" });
const plexThai = IBM_Plex_Sans_Thai({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin", "thai"],
  variable: "--font-plex-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Full House", template: "%s · Full House" },
  description: "Full House — KOL bookings for Bangkok venues",
  icons: { icon: "/brand/fh-logo-600.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F5F2EF",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${anton.variable} ${kanit.variable} ${plexMono.variable} ${plexThai.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
