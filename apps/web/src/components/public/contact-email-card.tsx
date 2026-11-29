"use client";

import { useState } from "react";
import { Check, Copy, Mail } from "lucide-react";

const CLINIC_EMAIL = "leperapiaoficial@gmail.com";

export function ContactEmailCard() {
  const [copied, setCopied] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(CLINIC_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <Mail aria-hidden="true" className="mb-3 size-6 text-primary" />
      <h3 className="font-semibold text-foreground">Fale com a recepção</h3>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <a
          href={`mailto:${CLINIC_EMAIL}?subject=${encodeURIComponent("Atendimento presencial — Leperapia Clinic")}`}
          className="inline-flex min-h-11 items-center break-all text-sm font-semibold text-primary underline underline-offset-4"
        >
          {CLINIC_EMAIL}
        </a>
        <button
          type="button"
          onClick={() => void copyEmail()}
          aria-label="Copiar endereço de e-mail da recepção"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
        >
          {copied ? (
            <>
              <Check aria-hidden="true" className="size-3.5 text-primary" />
              E-mail copiado
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="size-3.5" />
              Copiar e-mail
            </>
          )}
        </button>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Para dúvidas gerais sobre o atendimento presencial. Se o seu dispositivo
        não abrir um aplicativo de e-mail automaticamente, clique em{" "}
        <strong>Copiar e-mail</strong>. Use o portal para acompanhar
        agendamentos e evite enviar dados clínicos por e-mail.
      </p>
    </article>
  );
}
