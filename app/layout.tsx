import type { Metadata } from "next";
import { Pixelify_Sans, Space_Grotesk } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { TabPresenceHead } from "@/components/TabPresenceHead";
import { SideShutterProvider } from "@/components/ui/SideShutterTransition";
import "./globals.css";

const pixelifySans = Pixelify_Sans({
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  variable: "--font-pixel",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "+hello there",
  description: "Retro-cyberpunk engineering portfolio.",
  icons: {
    icon: "/assets/icon/Kurosaka.jpg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${pixelifySans.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg-canvas)] font-sans text-[var(--ink-primary)]">
        <ServiceWorkerRegister />
        <TabPresenceHead />
        <SideShutterProvider>{children}</SideShutterProvider>
      </body>
    </html>
  );
}
