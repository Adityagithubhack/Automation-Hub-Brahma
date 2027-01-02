import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import ThemeToggle from "@/components/ThemeToggle";
import InstallApp from "@/components/InstallApp";
import "./globals.css";
import "./public-home-dark.css";
import "./layout-refresh.css";
import "./mobile-redesign.css";
import "./visual-grade.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#070b16",
};

export const metadata: Metadata = {
  title: "Brahma — Creator Workspace",
  description: "Your YouTube creation and analytics workspace.",
  manifest: "/manifest.webmanifest",
  applicationName: "Brahma",
  appleWebApp: {
    capable: true,
    title: "Brahma",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png?v=4", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png?v=4", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=4", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "Brahma — Creator Workspace",
    description: "Your YouTube creation and analytics workspace.",
    images: [{ url: "/icons/icon-512.png?v=4", width: 512, height: 512, alt: "Brahma" }],
  },
  twitter: {
    card: "summary",
    title: "Brahma — Creator Workspace",
    description: "Your YouTube creation and analytics workspace.",
    images: ["/icons/icon-512.png?v=4"],
  },
  verification: {
    google: "thqydUm_xHfbgQb4FZ0I5AbyInSGneaP-PSnFikiNLI",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Thumbnails and the YouTube player come from these hosts on
            almost every screen; connecting early saves waiting later. */}
        <link rel="preconnect" href="https://i.ytimg.com" />
        <link rel="preconnect" href="https://yt3.ggpht.com" />
        <link rel="preconnect" href="https://www.youtube.com" />
      </head>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('brahma-theme-v1')==='light'?'light':'dark';document.documentElement.dataset.brahmaTheme=t;document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.dataset.brahmaTheme='dark';document.documentElement.style.colorScheme='dark';}",
          }}
        />
        {children}
        <ThemeToggle floating />
        <InstallApp />
      </body>
    </html>
  );
}
