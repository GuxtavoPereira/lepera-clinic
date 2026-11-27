import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { DevPalettePreview } from "@/components/dev/dev-palette-preview";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Leperapia Clinic — Psicologia Presencial",
    template: "%s | Leperapia Clinic",
  },
  description:
    "Atendimento psicológico presencial em Caraguatatuba (SP) e portal de acompanhamento clínico da Leperapia Clinic.",
  metadataBase: new URL("https://lepera-clinic.vercel.app"),
  openGraph: {
    title: "Leperapia Clinic — Psicologia Presencial",
    description:
      "Atendimento psicológico presencial com equipe qualificada e portal seguro para pacientes e responsáveis.",
    locale: "pt_BR",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        geistSans.variable,
        geistMono.variable,
        "font-sans",
        inter.variable,
      )}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('leperapia.theme');var d=t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){}",
          }}
        />
      </head>
      <body
        className={cn(
          "min-h-screen bg-background flex flex-col",
          inter.className,
        )}
      >
        {children}
        {process.env.NODE_ENV === "development" && <DevPalettePreview />}
      </body>
    </html>
  );
}
