import type { ReactNode } from "react";
import { useLang } from "@/hooks/useLang";

/**
 * Chrome around a career opened through a public share link.
 *
 * The career itself renders through the normal screens in read-only mode, so
 * a visitor sees exactly what the owner sees. This adds the two things that
 * context needs: a standing reminder that the career belongs to someone else,
 * and a way into the product for a visitor who arrived without an account.
 */

const I18N = {
  pt: {
    badge: "Somente leitura",
    viewing: (club: string) => `Você está vendo a carreira do ${club}`,
    cta: "Criar minha carreira",
    loading: "Carregando carreira…",
    goneTitle: "Link indisponível",
    goneBody: "Este link de compartilhamento foi desativado pelo dono da carreira, ou nunca existiu.",
    goneCta: "Conhecer o FC Career Hub",
  },
  en: {
    badge: "Read-only",
    viewing: (club: string) => `You are viewing the ${club} career`,
    cta: "Create my own career",
    loading: "Loading career…",
    goneTitle: "Link unavailable",
    goneBody: "This share link was turned off by the career's owner, or never existed.",
    goneCta: "Discover FC Career Hub",
  },
  es: {
    badge: "Solo lectura",
    viewing: (club: string) => `Estás viendo la carrera del ${club}`,
    cta: "Crear mi carrera",
    loading: "Cargando carrera…",
    goneTitle: "Enlace no disponible",
    goneBody: "El dueño de la carrera desactivó este enlace, o nunca existió.",
    goneCta: "Conocer FC Career Hub",
  },
  de: {
    badge: "Nur Lesen",
    viewing: (club: string) => `Du siehst die Karriere von ${club}`,
    cta: "Eigene Karriere erstellen",
    loading: "Karriere wird geladen…",
    goneTitle: "Link nicht verfügbar",
    goneBody: "Dieser Freigabelink wurde vom Besitzer deaktiviert oder hat nie existiert.",
    goneCta: "FC Career Hub entdecken",
  },
} as const;

function useT() {
  const [lang] = useLang();
  return I18N[lang as keyof typeof I18N] ?? I18N.pt;
}

export function SharedCareerLoading() {
  const t = useT();
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-3" style={{ background: "#07070c" }}>
      <div
        className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin"
        style={{ borderColor: "var(--club-primary)", borderTopColor: "transparent" }}
      />
      <p className="text-white/40 text-sm">{t.loading}</p>
    </div>
  );
}

export function SharedCareerUnavailable() {
  const t = useT();
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center" style={{ background: "#07070c" }}>
      <span className="text-5xl">🔗</span>
      <p className="text-white font-bold text-lg">{t.goneTitle}</p>
      <p className="text-white/40 text-sm max-w-sm leading-relaxed">{t.goneBody}</p>
      <a
        href="/"
        className="mt-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white"
        style={{ background: "var(--club-primary)" }}
      >
        {t.goneCta}
      </a>
    </div>
  );
}

export function SharedCareerFrame({ clubName, children }: { clubName: string; children: ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-col" style={{ height: "100dvh", overflow: "hidden" }}>
      <div
        className="flex items-center gap-2 px-4 py-2 flex-shrink-0"
        style={{
          background: "rgba(var(--club-primary-rgb),0.1)",
          borderBottom: "1px solid rgba(var(--club-primary-rgb),0.25)",
          paddingTop: "calc(env(safe-area-inset-top, 0px) + 8px)",
        }}
      >
        <span
          className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide flex-shrink-0"
          style={{ background: "var(--club-primary)", color: "#fff" }}
        >
          👁 {t.badge}
        </span>
        <span className="text-white/55 text-xs truncate min-w-0">{t.viewing(clubName)}</span>
        <a
          href="/"
          className="ml-auto px-3 py-1 rounded-lg text-[11px] font-bold flex-shrink-0"
          style={{ background: "rgba(255,255,255,0.08)", color: "var(--club-primary)" }}
        >
          {t.cta}
        </a>
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}
