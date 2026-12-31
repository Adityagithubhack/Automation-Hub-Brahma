import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";
import "./public-home-dark.css";
import "./layout-refresh.css";
import "./mobile-redesign.css";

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
};

export const metadata: Metadata = {
  title: "Brahma \u2014 Creator Workspace",
  description: "Your YouTube creation and analytics workspace.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('brahma-theme-v1')==='light'?'light':'dark';document.documentElement.dataset.brahmaTheme=t;document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.dataset.brahmaTheme='dark';document.documentElement.style.colorScheme='dark';}",
          }}
        />
        {children}
        <ThemeToggle floating />
      </body>
    </html>
  );
}
