import "@/styles/globals.css";

import { type Metadata } from "next";
import { Inter, Montserrat, Open_Sans, Roboto } from "next/font/google";

import { TRPCReactProvider } from "@/trpc/react";
import { SkeletonProvider } from "@/components/ui/skeleton-provider";
import { Toaster } from "@/components/ui/sonner";
import { CookieBanner } from "./_components/layout/CookieBanner";
import { LocationTrackerProvider } from "./_components/location/LocationTrackerProvider";
import { AppVersionGate } from "./_components/version/AppVersionGate";

export const metadata: Metadata = {
  title: "VBPL",
  description: "VBPL Mobile CRM for workforce and sales management",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "VBPL",
  },
  formatDetection: {
    telephone: false,
  },
  icons: [
    { rel: "icon", url: "/favicon.ico" },
    { rel: "apple-touch-icon", url: "/androidLogo.png" },
  ],
};

export const viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "swap",
});

const openSans = Open_Sans({
  subsets: ["latin"],
  variable: "--font-open-sans",
  display: "swap",
});

const roboto = Roboto({
  weight: ["300", "400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-roboto",
  display: "swap",
});

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html 
      lang="en" 
      className={`light ${inter.variable} ${montserrat.variable} ${openSans.variable} ${roboto.variable}`}
      style={{ colorScheme: 'light' }}
    >
      <body className="bg-background text-foreground selection:bg-primary/10 selection:text-primary min-h-screen antialiased">
        <TRPCReactProvider>
          <SkeletonProvider>
            <AppVersionGate>
              <LocationTrackerProvider>
                {children}
              </LocationTrackerProvider>
            </AppVersionGate>
            <Toaster />
            <CookieBanner />
          </SkeletonProvider>
        </TRPCReactProvider>
      </body>
    </html>
  );
}
