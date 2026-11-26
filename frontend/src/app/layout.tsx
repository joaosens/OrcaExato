import type { Metadata } from "next";
import logoFavicon from "@/assets/Logo.webp";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const SITE_URL = "https://orcaexato.senslabs.com.br";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default:
      "OrcaExato CPQ | Software CPQ para PMEs, Automação de Propostas Comerciais e Configure Price Quote",
    template: "%s | OrcaExato CPQ — Sens Labs",
  },
  description:
    "Software CPQ para PMEs industriais e comerciais (Configure, Price, Quote). Automatize propostas comerciais em PDF, calcule custos em centavos e milímetros inteiros com fórmulas AST seguras, bloqueie descontos abaixo da margem mínima e gere planos de corte 2D e Pix em 1 clique.",
  keywords: [
    "Software CPQ para PMEs",
    "Automação de Propostas Comerciais",
    "Configure Price Quote",
    "Orçamento Paramétrico",
    "Trava de Margem B2B",
    "Sistema de Orçamento Industrial",
    "Proposta Comercial em PDF",
    "Plano de Corte 2D",
    "OrcaExato",
    "Sens Labs",
  ],
  authors: [{ name: "Sens Labs", url: "https://senslabs.com.br" }],
  creator: "Sens Labs Software House",
  publisher: "Sens Labs",
  category: "Business Software",
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: SITE_URL,
    siteName: "OrcaExato CPQ — Sens Labs",
    title:
      "OrcaExato CPQ | Software CPQ para PMEs & Automação de Propostas Comerciais",
    description:
      "Abandone planilhas de Excel quebradas. Configure, precifique com trava de margem em centavos inteiros e gere propostas comerciais em PDF e Pix em segundos.",
    images: [
      {
        url: "/og-image.svg",
        width: 1200,
        height: 630,
        alt: "OrcaExato CPQ — Configure, Price & Quote com Margem Travada pela Sens Labs",
        type: "image/svg+xml",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title:
      "OrcaExato CPQ | Software CPQ para PMEs & Automação de Propostas Comerciais",
    description:
      "Motor determinístico Configure Price Quote: fórmulas AST seguras, Margin Guard contra descontos abusivos, PDF comercial, Ordem de Produção e Pix EMVCo.",
    images: ["/og-image.svg"],
  },
  icons: {
    icon: logoFavicon.src,
    shortcut: logoFavicon.src,
    apple: logoFavicon.src,
  },
};

const SOFTWARE_APPLICATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "OrcaExato CPQ",
  alternateName: "OrcaExato Micro-CPQ",
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "Configure Price Quote (CPQ)",
  operatingSystem: "Web, Cloud, Linux, Windows",
  inLanguage: "pt-BR",
  url: SITE_URL,
  image: `${SITE_URL}/og-image.svg`,
  description:
    "Software CPQ para PMEs especializado em automação de propostas comerciais, precificação paramétrica determinística em centavos e milímetros inteiros, trava de margem líquida, plano de corte 2D guilhotinado e aprovação pública com Pix.",
  featureList: [
    "Calculadora CPQ Dinâmica em Tempo Real",
    "Motor de Fórmulas Paramétricas AST sem eval()",
    "Trava de Margem Mínima (Margin Guard HTTP 422)",
    "Automação de Propostas Comerciais em PDF (Cliente e Oficina)",
    "Portal Público de Aprovação em 1 Clique com QR Code Pix EMVCo",
    "Plano de Corte 2D Guilhotinado e Controle RBAC Multi-Tenant",
  ],
  offers: {
    "@type": "AggregateOffer",
    priceCurrency: "BRL",
    lowPrice: "199.00",
    highPrice: "2490.00",
    offerCount: "3",
  },
  publisher: {
    "@type": "Organization",
    name: "Sens Labs",
    url: "https://senslabs.com.br",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(SOFTWARE_APPLICATION_JSON_LD),
          }}
        />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
