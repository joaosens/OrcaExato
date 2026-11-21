import type { Metadata } from "next";
import { LandingCpqShowcase } from "@/components/LandingCpqShowcase";

export const metadata: Metadata = {
  title: "Calculadora CPQ Dinâmica & Proposta Instantânea",
  description:
    "Simule licenças, setup AST e integração ERP em tempo real com trava de margem e preview de proposta comercial em PDF.",
};

export default function LandingPage() {
  return <LandingCpqShowcase />;
}
