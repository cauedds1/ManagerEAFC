import { Resend } from "resend";

function getResend(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    throw new Error("RESEND_API_KEY is not configured. Email sending is unavailable.");
  }
  return new Resend(key);
}

// Display name melhora entregabilidade — nunca deixe sem nome antes do <email>
const FROM_ADDRESS = process.env.RESEND_FROM_EMAIL ?? "noreply@fccareerhub.com";
const FROM = `FC Career Hub <${FROM_ADDRESS}>`;
const ADMIN_EMAIL = process.env.RESEND_ADMIN_EMAIL ?? "admin@fccareerhub.com";
// ADMIN_ALERT_EMAIL: configure esta variável no painel da hospedagem para receber
// alertas de novos usuários, assinaturas e bug reports. Se não configurada, usa
// RESEND_ADMIN_EMAIL como fallback. Se nenhum dos dois estiver definido, alertas
// são silenciados.
const ADMIN_ALERT_EMAIL = process.env.ADMIN_ALERT_EMAIL ?? process.env.RESEND_ADMIN_EMAIL ?? "";
const BASE_URL = process.env.PUBLIC_BASE_URL ?? "https://fccareerhub.com";

// ─── Wrapper de entregabilidade ───────────────────────────────────────────────
// Adiciona headers obrigatórios para passar filtros do Gmail/Outlook/Yahoo.
// Usar em todos os envios para usuários (não em alertas internos de admin).
async function sendTransactional(
  to: string,
  subject: string,
  html: string,
  replyTo?: string,
): Promise<void> {
  const unsubscribeMailto = `mailto:${FROM_ADDRESS}?subject=unsubscribe`;
  const unsubscribeUrl = `${BASE_URL}/unsubscribe?email=${encodeURIComponent(to)}`;
  await getResend().emails.send({
    from: FROM,
    to,
    replyTo: replyTo ?? ADMIN_EMAIL,
    subject,
    html,
    headers: {
      // Exigido pelo Gmail para bulk senders desde fev/2024
      "List-Unsubscribe": `<${unsubscribeMailto}>, <${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      // Identifica o tipo de email para filtros e relatórios
      "X-Entity-Ref-ID": `fccareerhub-${Date.now()}`,
    },
  });
}

type Lang = "pt" | "en" | "de" | "es";

function t(lang: Lang, strings: { pt: string; en: string; de: string; es?: string }): string {
  if (lang === "es") return strings.es ?? strings.en;
  return strings[lang] ?? strings.pt;
}

// ─── Shared layout ────────────────────────────────────────────────────────────

function layout(content: string, accentColor = "#16a34a"): string {
  return `<!DOCTYPE html>
<html lang="pt">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#0a0814;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0814;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#12101f;border-radius:12px;overflow:hidden;border:1px solid #1e1a35;">
        <tr>
          <td style="background:linear-gradient(135deg,${accentColor},${darken(accentColor)});padding:28px 40px;text-align:center;">
            <img src="${BASE_URL}/logo.png" alt="FC Career Hub" width="52" height="52" style="display:block;margin:0 auto 10px;border-radius:12px;" />
            <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.3px;">FC Career Hub</h1>
          </td>
        </tr>
        <tr><td style="padding:36px 40px;">${content}</td></tr>
        <tr>
          <td style="background:#0a0814;padding:18px 40px;text-align:center;border-top:1px solid #1e1a35;">
            <p style="color:#4a4568;font-size:12px;margin:0 0 6px;">FC Career Hub · fccareerhub.com</p>
            <p style="color:#2d2b42;font-size:11px;margin:0;">
              Você está recebendo este email por ter uma conta no FC Career Hub. ·
              <a href="${BASE_URL}/unsubscribe" style="color:#3d3a56;text-decoration:underline;">Cancelar recebimento</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function darken(hex: string): string {
  const map: Record<string, string> = {
    "#16a34a": "#15803d",
    "#1d4ed8": "#1e40af",
    "#dc2626": "#b91c1c",
    "#7c3aed": "#6d28d9",
    "#d97706": "#b45309",
    "#0891b2": "#0e7490",
    "#db2777": "#be185d",
  };
  return map[hex] ?? hex;
}

function btn(label: string, url: string, color = "#16a34a"): string {
  return `<table cellpadding="0" cellspacing="0" style="margin:24px 0;">
    <tr><td style="background:${color};border-radius:8px;">
      <a href="${url}" style="display:inline-block;padding:13px 28px;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none;">${label}</a>
    </td></tr>
  </table>`;
}

function heading(text: string): string {
  return `<h2 style="color:#f1f5f9;font-size:20px;font-weight:600;margin:0 0 14px;">${text}</h2>`;
}

function para(text: string): string {
  return `<p style="color:#94a3b8;font-size:15px;line-height:1.65;margin:0 0 16px;">${text}</p>`;
}

function greeting(name: string, lang: Lang): string {
  const msg = t(lang, { pt: `Olá, <strong style="color:#f1f5f9;">${name}</strong>`, en: `Hi, <strong style="color:#f1f5f9;">${name}</strong>`, de: `Hallo, <strong style="color:#f1f5f9;">${name}</strong>` });
  return `<p style="color:#94a3b8;font-size:14px;margin:0 0 10px;">${msg}</p>`;
}

function fallbackLink(url: string, lang: Lang): string {
  const label = t(lang, { pt: "Se o botão não funcionar, copie e cole o link abaixo:", en: "If the button doesn't work, copy and paste the link below:", de: "Falls der Button nicht funktioniert, kopiere den Link:" });
  return `<p style="color:#64748b;font-size:13px;margin:16px 0 6px;">${label}</p>
<p style="background:#0a0814;border-radius:6px;padding:10px 12px;color:#94a3b8;font-size:12px;word-break:break-all;margin:0 0 20px;">${url}</p>`;
}

// ─── 1. Verificação de e-mail ─────────────────────────────────────────────────

export async function sendVerificationEmail(email: string, name: string, code: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Confirme seu e-mail — FC Career Hub", en: "Confirm your email — FC Career Hub", de: "E-Mail bestätigen — FC Career Hub" });

  const codeLabel = t(lang, { pt: "Código de verificação", en: "Verification code", de: "Bestätigungscode" });
  const expiryNote = t(lang, { pt: "Expira em 24 horas", en: "Expires in 24 hours", de: "Läuft in 24 Stunden ab" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Confirme seu endereço de e-mail", en: "Confirm your email address", de: "Bestätige deine E-Mail-Adresse" }))}
    ${para(t(lang, {
      pt: "Use o código abaixo para confirmar sua conta. Após a confirmação você será conectado automaticamente.",
      en: "Use the code below to confirm your account. After confirmation you'll be signed in automatically.",
      de: "Verwende den Code unten, um dein Konto zu bestätigen. Nach der Bestätigung wirst du automatisch angemeldet.",
    }))}
    <div style="text-align:center;margin:28px 0;padding:28px 24px;background:#0a0814;border-radius:12px;border:2px solid rgba(22,163,74,0.35);">
      <p style="color:#64748b;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;margin:0 0 16px;font-weight:600;">${codeLabel}</p>
      <span style="font-size:52px;font-weight:800;color:#f1f5f9;letter-spacing:14px;font-family:'Courier New',Courier,monospace;display:inline-block;line-height:1;">${code}</span>
      <p style="color:#4a4568;font-size:12px;margin:16px 0 0;">${expiryNote}</p>
    </div>
    <p style="color:#64748b;font-size:12px;margin:0;">${t(lang, { pt: "Se você não criou uma conta, ignore este e-mail.", en: "If you didn't create an account, you can ignore this email.", de: "Falls du kein Konto erstellt hast, ignoriere diese E-Mail." })}</p>
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── 2. Boas-vindas ───────────────────────────────────────────────────────────

export async function sendWelcomeEmail(email: string, name: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Bem-vindo ao FC Career Hub! ⚽", en: "Welcome to FC Career Hub! ⚽", de: "Willkommen bei FC Career Hub! ⚽" });

  const features: Record<Lang, string[]> = {
    pt: ["📊 Registre partidas, elenco e estatísticas", "🤖 Gere notícias e interações com IA", "🏆 Documente títulos e conquistas", "🌐 Compartilhe sua carreira na comunidade"],
    en: ["📊 Track matches, squad and stats", "🤖 Generate AI-powered news and board interactions", "🏆 Document your titles and trophies", "🌐 Share your career with the community"],
    de: ["📊 Spiele, Kader und Stats verfolgen", "🤖 KI-generierte News und Vereinsinteraktionen", "🏆 Titel und Trophäen dokumentieren", "🌐 Karriere in der Community teilen"],
    es: ["📊 Registra partidos, plantilla y estadísticas", "🤖 Genera noticias e interacciones con IA", "🏆 Documenta títulos y conquistas", "🌐 Comparte tu carrera con la comunidad"],
  };

  const listItems = features[lang].map((f) => `<li style="color:#94a3b8;font-size:14px;padding:4px 0;">${f}</li>`).join("");

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Sua conta está ativa! 🎉", en: "Your account is active! 🎉", de: "Dein Konto ist aktiv! 🎉" }))}
    ${para(t(lang, {
      pt: "Bem-vindo ao FC Career Hub — o lugar feito para gerenciar sua carreira no EA Sports FC com o nível de detalhe que o modo carreira merece.",
      en: "Welcome to FC Career Hub — built to manage your EA Sports FC career with the depth it deserves.",
      de: "Willkommen bei FC Career Hub — für deine EA Sports FC Karriere mit dem Detailgrad, den sie verdient.",
    }))}
    <ul style="margin:0 0 20px;padding-left:20px;">${listItems}</ul>
    ${btn(t(lang, { pt: "Começar agora", en: "Get started", de: "Jetzt starten" }), `${BASE_URL}/`)}
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── 3. Redefinição de senha ──────────────────────────────────────────────────

export async function sendPasswordResetEmail(email: string, name: string, code: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Redefinir senha — FC Career Hub", en: "Reset your password — FC Career Hub", de: "Passwort zurücksetzen — FC Career Hub" });

  const codeLabel = t(lang, { pt: "Código de redefinição", en: "Reset code", de: "Rücksetzcode" });
  const expiryNote = t(lang, { pt: "Expira em 1 hora", en: "Expires in 1 hour", de: "Läuft in 1 Stunde ab" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Redefinição de senha solicitada", en: "Password reset requested", de: "Passwort zurücksetzen" }))}
    ${para(t(lang, {
      pt: "Use o código abaixo para redefinir sua senha.",
      en: "Use the code below to reset your password.",
      de: "Verwende den Code unten, um dein Passwort zurückzusetzen.",
    }))}
    <div style="text-align:center;margin:28px 0;padding:28px 24px;background:#0a0814;border-radius:12px;border:2px solid rgba(29,78,216,0.35);">
      <p style="color:#64748b;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;margin:0 0 16px;font-weight:600;">${codeLabel}</p>
      <span style="font-size:52px;font-weight:800;color:#f1f5f9;letter-spacing:14px;font-family:'Courier New',Courier,monospace;display:inline-block;line-height:1;">${code}</span>
      <p style="color:#4a4568;font-size:12px;margin:16px 0 0;">${expiryNote}</p>
    </div>
    <p style="color:#64748b;font-size:12px;margin:0;">${t(lang, { pt: "Se você não solicitou isso, ignore este e-mail — sua senha não será alterada.", en: "If you didn't request this, ignore this email — your password won't change.", de: "Falls du das nicht angefordert hast, ignoriere diese E-Mail." })}</p>
  `;

  await sendTransactional(email, subject, layout(body, "#1d4ed8"));
}

// ─── 4. Assinatura ativada ────────────────────────────────────────────────────

export async function sendSubscriptionActivatedEmail(email: string, name: string, plan: "pro" | "ultra", lang: Lang = "pt"): Promise<void> {
  const planLabel = plan === "ultra" ? "Ultra" : "Pro";
  const subject = t(lang, { pt: `Plano ${planLabel} ativado! 🏆`, en: `${planLabel} plan activated! 🏆`, de: `${planLabel}-Plan aktiviert! 🏆` });

  const perks: Record<"pro" | "ultra", Record<Lang, string[]>> = {
    pro: {
      pt: ["✅ Gerações de IA aumentadas", "✅ Acesso a recursos avançados de elenco", "✅ Publicações na comunidade sem limite diário"],
      en: ["✅ More AI generations per day", "✅ Advanced squad features", "✅ Unlimited community posts"],
      de: ["✅ Mehr KI-Generierungen pro Tag", "✅ Erweiterte Kader-Funktionen", "✅ Unbegrenzte Community-Posts"],
      es: ["✅ Más generaciones de IA por día", "✅ Funciones avanzadas de plantilla", "✅ Posts ilimitados en la comunidad"],
    },
    ultra: {
      pt: ["✅ Gerações de IA ilimitadas", "✅ Acesso ao GPT-4 para notícias premium", "✅ Todos os recursos Pro incluídos", "✅ Suporte prioritário"],
      en: ["✅ Unlimited AI generations", "✅ GPT-4 for premium news", "✅ All Pro features included", "✅ Priority support"],
      de: ["✅ Unbegrenzte KI-Generierungen", "✅ GPT-4 für Premium-News", "✅ Alle Pro-Funktionen enthalten", "✅ Prioritätssupport"],
      es: ["✅ Generaciones de IA ilimitadas", "✅ GPT-4 para noticias premium", "✅ Todas las funciones Pro incluidas", "✅ Soporte prioritario"],
    },
  };

  const listItems = perks[plan][lang].map((p) => `<li style="color:#94a3b8;font-size:14px;padding:4px 0;">${p}</li>`).join("");

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: `Bem-vindo ao plano ${planLabel}! 🎉`, en: `Welcome to the ${planLabel} plan! 🎉`, de: `Willkommen im ${planLabel}-Plan! 🎉` }))}
    ${para(t(lang, { pt: "Sua assinatura está ativa. Aqui está o que você desbloqueou:", en: "Your subscription is now active. Here's what you've unlocked:", de: "Dein Abo ist aktiv. Das hast du freigeschaltet:" }))}
    <ul style="margin:0 0 20px;padding-left:20px;">${listItems}</ul>
    ${btn(t(lang, { pt: "Ir para o app", en: "Open the app", de: "App öffnen" }), `${BASE_URL}/`, "#7c3aed")}
  `;

  await sendTransactional(email, subject, layout(body, "#7c3aed"));
}

// ─── 5. Renovação próxima ─────────────────────────────────────────────────────

export async function sendRenewalReminderEmail(email: string, name: string, plan: string, renewalDate: string, amount: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Sua assinatura renova em 3 dias", en: "Your subscription renews in 3 days", de: "Dein Abo verlängert sich in 3 Tagen" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Lembrete de renovação", en: "Renewal reminder", de: "Erinnerung an Verlängerung" }))}
    ${para(t(lang, {
      pt: `Sua assinatura <strong style="color:#f1f5f9;">${plan}</strong> será renovada automaticamente em <strong style="color:#f1f5f9;">${renewalDate}</strong> por <strong style="color:#f1f5f9;">${amount}</strong>.`,
      en: `Your <strong style="color:#f1f5f9;">${plan}</strong> subscription will automatically renew on <strong style="color:#f1f5f9;">${renewalDate}</strong> for <strong style="color:#f1f5f9;">${amount}</strong>.`,
      de: `Dein <strong style="color:#f1f5f9;">${plan}</strong>-Abo verlängert sich automatisch am <strong style="color:#f1f5f9;">${renewalDate}</strong> für <strong style="color:#f1f5f9;">${amount}</strong>.`,
    }))}
    ${para(t(lang, { pt: "Para cancelar ou gerenciar sua assinatura, acesse as configurações da conta.", en: "To cancel or manage your subscription, visit account settings.", de: "Um dein Abo zu verwalten oder zu kündigen, gehe zu den Kontoeinstellungen." }))}
    ${btn(t(lang, { pt: "Gerenciar assinatura", en: "Manage subscription", de: "Abo verwalten" }), `${BASE_URL}/settings`, "#d97706")}
  `;

  await sendTransactional(email, subject, layout(body, "#d97706"));
}

// ─── 6. Assinatura cancelada (agendado) ───────────────────────────────────────

export async function sendSubscriptionCancelledEmail(email: string, name: string, plan: string, accessUntil: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Cancelamento confirmado — FC Career Hub", en: "Cancellation confirmed — FC Career Hub", de: "Kündigung bestätigt — FC Career Hub" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Cancelamento agendado", en: "Cancellation scheduled", de: "Kündigung geplant" }))}
    ${para(t(lang, {
      pt: `Recebemos seu pedido de cancelamento. Você ainda tem acesso a todos os recursos do plano <strong style="color:#f1f5f9;">${plan}</strong> até <strong style="color:#f1f5f9;">${accessUntil}</strong>.`,
      en: `We've received your cancellation request. You still have full access to the <strong style="color:#f1f5f9;">${plan}</strong> plan until <strong style="color:#f1f5f9;">${accessUntil}</strong>.`,
      de: `Wir haben deine Kündigungsanfrage erhalten. Du hast bis zum <strong style="color:#f1f5f9;">${accessUntil}</strong> vollen Zugriff auf den <strong style="color:#f1f5f9;">${plan}</strong>-Plan.`,
    }))}
    ${para(t(lang, { pt: "Após essa data, sua conta voltará ao plano gratuito automaticamente.", en: "After that date, your account will automatically revert to the free plan.", de: "Danach wird dein Konto automatisch auf den kostenlosen Plan zurückgesetzt." }))}
    ${btn(t(lang, { pt: "Reativar assinatura", en: "Reactivate subscription", de: "Abo reaktivieren" }), `${BASE_URL}/settings`, "#0891b2")}
  `;

  await sendTransactional(email, subject, layout(body, "#0891b2"));
}

// ─── 7. Downgrade para free ───────────────────────────────────────────────────

export async function sendDowngradeToFreeEmail(email: string, name: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Seu acesso Pro/Ultra expirou", en: "Your Pro/Ultra access has ended", de: "Dein Pro/Ultra-Zugang ist abgelaufen" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Voltou ao plano gratuito", en: "Back to the free plan", de: "Zurück zum kostenlosen Plan" }))}
    ${para(t(lang, {
      pt: "Sua assinatura expirou e sua conta voltou ao plano gratuito. Seus dados e carreira estão todos preservados.",
      en: "Your subscription has expired and your account is now on the free plan. All your data and career are preserved.",
      de: "Dein Abo ist abgelaufen und dein Konto ist jetzt im kostenlosen Plan. Alle deine Daten und deine Karriere sind erhalten.",
    }))}
    ${para(t(lang, { pt: "Quer continuar com todos os recursos? Assine novamente a qualquer momento.", en: "Want to keep all features? You can resubscribe any time.", de: "Willst du alle Funktionen behalten? Du kannst jederzeit erneut abonnieren." }))}
    ${btn(t(lang, { pt: "Ver planos", en: "View plans", de: "Pläne ansehen" }), `${BASE_URL}/settings#plans`)}
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── 8. Falha no pagamento ────────────────────────────────────────────────────

export async function sendPaymentFailedEmail(email: string, name: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Falha no pagamento — ação necessária", en: "Payment failed — action required", de: "Zahlung fehlgeschlagen — Aktion erforderlich" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Não conseguimos processar seu pagamento", en: "We couldn't process your payment", de: "Wir konnten deine Zahlung nicht verarbeiten" }))}
    ${para(t(lang, {
      pt: "Houve um problema ao cobrar sua assinatura. Para manter o acesso aos recursos premium, por favor atualize seu método de pagamento.",
      en: "There was a problem charging your subscription. To keep your premium access, please update your payment method.",
      de: "Bei der Abbuchung deines Abos ist ein Problem aufgetreten. Bitte aktualisiere deine Zahlungsmethode, um deinen Premium-Zugang zu behalten.",
    }))}
    ${btn(t(lang, { pt: "Atualizar pagamento", en: "Update payment", de: "Zahlung aktualisieren" }), `${BASE_URL}/settings`, "#dc2626")}
  `;

  await sendTransactional(email, subject, layout(body, "#dc2626"));
}

// ─── 9. Título conquistado ────────────────────────────────────────────────────

export async function sendTrophyWonEmail(email: string, name: string, trophyName: string, clubName: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: `🏆 Campeão! ${trophyName}`, en: `🏆 Champion! ${trophyName}`, de: `🏆 Meister! ${trophyName}` });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: `${clubName} é CAMPEÃO! 🏆`, en: `${clubName} are CHAMPIONS! 🏆`, de: `${clubName} ist MEISTER! 🏆` }))}
    ${para(t(lang, {
      pt: `Parabéns pelo título de <strong style="color:#f1f5f9;">${trophyName}</strong>! Uma conquista histórica para o seu clube. Registre esse momento na sua carreira e compartilhe com a comunidade.`,
      en: `Congratulations on winning the <strong style="color:#f1f5f9;">${trophyName}</strong>! A historic achievement for your club. Save this moment in your career and share it with the community.`,
      de: `Herzlichen Glückwunsch zum Gewinn der <strong style="color:#f1f5f9;">${trophyName}</strong>! Eine historische Errungenschaft für deinen Verein.`,
    }))}
    ${btn(t(lang, { pt: "Ver minha carreira", en: "View my career", de: "Karriere ansehen" }), `${BASE_URL}/`)}
  `;

  await sendTransactional(email, subject, layout(body, "#d97706"));
}

// ─── 10. Nova temporada iniciada ──────────────────────────────────────────────

export async function sendNewSeasonEmail(email: string, name: string, seasonLabel: string, clubName: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: `Temporada ${seasonLabel} começou! ⚽`, en: `Season ${seasonLabel} has started! ⚽`, de: `Saison ${seasonLabel} hat begonnen! ⚽` });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: `Começa a temporada ${seasonLabel}! 🚀`, en: `Season ${seasonLabel} kicks off! 🚀`, de: `Saison ${seasonLabel} beginnt! 🚀` }))}
    ${para(t(lang, {
      pt: `Uma nova temporada com o <strong style="color:#f1f5f9;">${clubName}</strong> está começando. Defina seus objetivos, monte o elenco e faça história.`,
      en: `A new season with <strong style="color:#f1f5f9;">${clubName}</strong> is starting. Set your goals, build your squad, and make history.`,
      de: `Eine neue Saison mit <strong style="color:#f1f5f9;">${clubName}</strong> beginnt. Setze deine Ziele, baue deinen Kader auf und schreibe Geschichte.`,
    }))}
    ${btn(t(lang, { pt: "Gerenciar temporada", en: "Manage season", de: "Saison verwalten" }), `${BASE_URL}/`)}
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── 11. Resumo semanal ───────────────────────────────────────────────────────

export async function sendWeeklySummaryEmail(
  email: string,
  name: string,
  clubName: string,
  seasonLabel: string,
  stats: { matches: number; wins: number; draws: number; losses: number; position?: number; competition?: string },
  lang: Lang = "pt",
): Promise<void> {
  const subject = t(lang, { pt: `Resumo da semana — ${clubName}`, en: `Weekly summary — ${clubName}`, de: `Wochenzusammenfassung — ${clubName}` });

  const rows = [
    [t(lang, { pt: "Partidas", en: "Matches", de: "Spiele" }), String(stats.matches)],
    [t(lang, { pt: "Vitórias", en: "Wins", de: "Siege" }), String(stats.wins)],
    [t(lang, { pt: "Empates", en: "Draws", de: "Unentschieden" }), String(stats.draws)],
    [t(lang, { pt: "Derrotas", en: "Losses", de: "Niederlagen" }), String(stats.losses)],
    ...(stats.position ? [[t(lang, { pt: "Posição na tabela", en: "League position", de: "Tabellenposition" }), `${stats.position}º`]] : []),
  ]
    .map(([label, val]) => `<tr><td style="color:#94a3b8;font-size:14px;padding:8px 0;border-bottom:1px solid #1e1a35;">${label}</td><td style="color:#f1f5f9;font-size:14px;font-weight:600;padding:8px 0;border-bottom:1px solid #1e1a35;text-align:right;">${val}</td></tr>`)
    .join("");

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: `Sua semana com o ${clubName} 📰`, en: `Your week with ${clubName} 📰`, de: `Deine Woche mit ${clubName} 📰` }))}
    ${para(t(lang, { pt: `Aqui está o resumo da semana na temporada <strong style="color:#f1f5f9;">${seasonLabel}</strong>:`, en: `Here's your summary for season <strong style="color:#f1f5f9;">${seasonLabel}</strong>:`, de: `Hier ist deine Zusammenfassung für Saison <strong style="color:#f1f5f9;">${seasonLabel}</strong>:` }))}
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${rows}</table>
    ${btn(t(lang, { pt: "Ver carreira completa", en: "View full career", de: "Vollständige Karriere ansehen" }), `${BASE_URL}/`)}
  `;

  await sendTransactional(email, subject, layout(body, "#0891b2"));
}

// ─── 12. Lembrete de inatividade ──────────────────────────────────────────────

export async function sendInactivityReminderEmail(email: string, name: string, clubName?: string, seasonLabel?: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Sua carreira está te esperando ⚽", en: "Your career is waiting for you ⚽", de: "Deine Karriere wartet auf dich ⚽" });

  const clubLine = clubName
    ? t(lang, {
        pt: `O <strong style="color:#f1f5f9;">${clubName}</strong>${seasonLabel ? ` na temporada ${seasonLabel}` : ""} precisa de você.`,
        en: `<strong style="color:#f1f5f9;">${clubName}</strong>${seasonLabel ? ` in season ${seasonLabel}` : ""} needs you.`,
        de: `<strong style="color:#f1f5f9;">${clubName}</strong>${seasonLabel ? ` in Saison ${seasonLabel}` : ""} braucht dich.`,
      })
    : "";

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Faz uns dias que você não aparece... 👀", en: "It's been a while... 👀", de: "Es ist eine Weile her... 👀" }))}
    ${para(t(lang, { pt: "A temporada não para, e sua carreira está esperando por novas decisões.", en: "The season doesn't stop, and your career is waiting for new decisions.", de: "Die Saison läuft weiter und deine Karriere wartet auf neue Entscheidungen." }))}
    ${clubLine ? `<p style="color:#94a3b8;font-size:15px;line-height:1.65;margin:0 0 16px;">${clubLine}</p>` : ""}
    ${btn(t(lang, { pt: "Voltar ao jogo", en: "Get back in the game", de: "Zurück ins Spiel" }), `${BASE_URL}/`)}
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── 13. Carreira pausada ─────────────────────────────────────────────────────

export async function sendCareerPausedEmail(email: string, name: string, clubName: string, seasonLabel: string, daysSince: number, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: `${clubName} aguarda seu retorno`, en: `${clubName} is waiting for you`, de: `${clubName} wartet auf dich` });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Sua temporada está pausada ⏸️", en: "Your season is on hold ⏸️", de: "Deine Saison liegt auf Eis ⏸️" }))}
    ${para(t(lang, {
      pt: `Sua temporada <strong style="color:#f1f5f9;">${seasonLabel}</strong> com o <strong style="color:#f1f5f9;">${clubName}</strong> está sem atualizações há <strong style="color:#f1f5f9;">${daysSince} dias</strong>.`,
      en: `Your <strong style="color:#f1f5f9;">${seasonLabel}</strong> season with <strong style="color:#f1f5f9;">${clubName}</strong> hasn't been updated in <strong style="color:#f1f5f9;">${daysSince} days</strong>.`,
      de: `Deine Saison <strong style="color:#f1f5f9;">${seasonLabel}</strong> mit <strong style="color:#f1f5f9;">${clubName}</strong> wurde seit <strong style="color:#f1f5f9;">${daysSince} Tagen</strong> nicht aktualisiert.`,
    }))}
    ${para(t(lang, { pt: "Registre suas últimas partidas, atualize o elenco e mantenha a história viva.", en: "Log your latest matches, update your squad, and keep the story going.", de: "Trage deine letzten Spiele ein, aktualisiere deinen Kader und halte die Geschichte am Laufen." }))}
    ${btn(t(lang, { pt: "Retomar carreira", en: "Resume career", de: "Karriere fortsetzen" }), `${BASE_URL}/`)}
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── 14. Post curtido/comentado ───────────────────────────────────────────────

export async function sendPostInteractionEmail(
  email: string,
  name: string,
  type: "liked" | "commented",
  actorUsername: string,
  postPreview: string,
  lang: Lang = "pt",
): Promise<void> {
  const subject =
    type === "liked"
      ? t(lang, { pt: `@${actorUsername} curtiu seu post`, en: `@${actorUsername} liked your post`, de: `@${actorUsername} hat deinen Post geliked` })
      : t(lang, { pt: `@${actorUsername} comentou no seu post`, en: `@${actorUsername} commented on your post`, de: `@${actorUsername} hat deinen Post kommentiert` });

  const action =
    type === "liked"
      ? t(lang, { pt: "curtiu", en: "liked", de: "hat geliked" })
      : t(lang, { pt: "comentou em", en: "commented on", de: "hat kommentiert" });

  const body = `
    ${greeting(name, lang)}
    ${heading(subject)}
    ${para(t(lang, { pt: `<strong style="color:#f1f5f9;">@${actorUsername}</strong> ${action} seu post:`, en: `<strong style="color:#f1f5f9;">@${actorUsername}</strong> ${action} your post:`, de: `<strong style="color:#f1f5f9;">@${actorUsername}</strong> ${action} deinen Post:` }))}
    <div style="background:#0a0814;border-left:3px solid #7c3aed;border-radius:6px;padding:14px 16px;margin:0 0 20px;">
      <p style="color:#94a3b8;font-size:14px;margin:0;font-style:italic;">"${postPreview.slice(0, 120)}${postPreview.length > 120 ? "…" : ""}"</p>
    </div>
    ${btn(t(lang, { pt: "Ver na comunidade", en: "View in community", de: "In der Community ansehen" }), `${BASE_URL}/community`, "#7c3aed")}
  `;

  await sendTransactional(email, subject, layout(body, "#7c3aed"));
}

// ─── 15. Post repostado ───────────────────────────────────────────────────────

export async function sendPostRepostedEmail(email: string, name: string, actorUsername: string, postPreview: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: `@${actorUsername} repostou seu conteúdo 🔁`, en: `@${actorUsername} reposted your content 🔁`, de: `@${actorUsername} hat deinen Inhalt geteilt 🔁` });

  const body = `
    ${greeting(name, lang)}
    ${heading(subject)}
    ${para(t(lang, {
      pt: `<strong style="color:#f1f5f9;">@${actorUsername}</strong> repostou sua publicação para os seguidores dele. Seu conteúdo está se espalhando!`,
      en: `<strong style="color:#f1f5f9;">@${actorUsername}</strong> reposted your publication to their followers. Your content is spreading!`,
      de: `<strong style="color:#f1f5f9;">@${actorUsername}</strong> hat deine Veröffentlichung geteilt. Dein Inhalt verbreitet sich!`,
    }))}
    <div style="background:#0a0814;border-left:3px solid #db2777;border-radius:6px;padding:14px 16px;margin:0 0 20px;">
      <p style="color:#94a3b8;font-size:14px;margin:0;font-style:italic;">"${postPreview.slice(0, 120)}${postPreview.length > 120 ? "…" : ""}"</p>
    </div>
    ${btn(t(lang, { pt: "Ver na comunidade", en: "View in community", de: "In der Community ansehen" }), `${BASE_URL}/community`, "#db2777")}
  `;

  await sendTransactional(email, subject, layout(body, "#db2777"));
}

// ─── 16. Limite de IA atingido ────────────────────────────────────────────────

export async function sendAiLimitReachedEmail(email: string, name: string, limit: number, plan: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Limite de IA atingido hoje", en: "AI limit reached today", de: "KI-Limit heute erreicht" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Você usou todas as gerações de hoje 🤖", en: "You've used all AI generations for today 🤖", de: "Du hast alle KI-Generierungen für heute genutzt 🤖" }))}
    ${para(t(lang, {
      pt: `No plano <strong style="color:#f1f5f9;">${plan}</strong>, o limite é de <strong style="color:#f1f5f9;">${limit} gerações por dia</strong>. Seu limite é redefinido automaticamente à meia-noite.`,
      en: `On the <strong style="color:#f1f5f9;">${plan}</strong> plan, the limit is <strong style="color:#f1f5f9;">${limit} generations per day</strong>. Your limit resets automatically at midnight.`,
      de: `Im <strong style="color:#f1f5f9;">${plan}</strong>-Plan liegt das Limit bei <strong style="color:#f1f5f9;">${limit} Generierungen pro Tag</strong>. Dein Limit wird automatisch um Mitternacht zurückgesetzt.`,
    }))}
    ${para(t(lang, { pt: "Quer mais? Faça upgrade para continuar gerando notícias, análises e interações sem parar.", en: "Want more? Upgrade to keep generating news, analysis and interactions without stopping.", de: "Willst du mehr? Upgrade, um weiterhin News, Analysen und Interaktionen zu generieren." }))}
    ${btn(t(lang, { pt: "Ver planos", en: "View plans", de: "Pläne ansehen" }), `${BASE_URL}/settings#plans`, "#7c3aed")}
  `;

  await sendTransactional(email, subject, layout(body, "#7c3aed"));
}

// ─── 17. Referral convertido ──────────────────────────────────────────────────

export async function sendReferralConvertedEmail(email: string, name: string, referredName: string, lang: Lang = "pt"): Promise<void> {
  const subject = t(lang, { pt: "Sua indicação virou assinante! 🎉", en: "Your referral just subscribed! 🎉", de: "Deine Empfehlung hat abonniert! 🎉" });

  const body = `
    ${greeting(name, lang)}
    ${heading(t(lang, { pt: "Indicação convertida! 🏅", en: "Referral converted! 🏅", de: "Empfehlung konvertiert! 🏅" }))}
    ${para(t(lang, {
      pt: `<strong style="color:#f1f5f9;">${referredName}</strong> usou seu link de indicação e acaba de assinar o FC Career Hub. Obrigado por fazer a comunidade crescer!`,
      en: `<strong style="color:#f1f5f9;">${referredName}</strong> used your referral link and just subscribed to FC Career Hub. Thanks for helping the community grow!`,
      de: `<strong style="color:#f1f5f9;">${referredName}</strong> hat deinen Empfehlungslink genutzt und FC Career Hub abonniert. Danke, dass du die Community wachsen lässt!`,
    }))}
    ${btn(t(lang, { pt: "Ver meu link de indicação", en: "View my referral link", de: "Meinen Empfehlungslink ansehen" }), `${BASE_URL}/settings`)}
  `;

  await sendTransactional(email, subject, layout(body));
}

// ─── Alertas internos (admin) ────────────────────────────────────────────────

function adminRow(label: string, value: string): string {
  return `<tr>
    <td style="padding:10px 0;border-bottom:1px solid #1e1a35;color:#64748b;font-size:13px;text-transform:uppercase;letter-spacing:0.5px;width:120px;vertical-align:top;">${label}</td>
    <td style="padding:10px 0;border-bottom:1px solid #1e1a35;color:#f1f5f9;font-size:15px;vertical-align:top;">${value}</td>
  </tr>`;
}

function adminTimestamp(): string {
  return new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

// Alerta: novo usuário confirmado (disparado após verificação de e-mail)
export async function sendAdminAlertNewUser(name: string, userEmail: string): Promise<void> {
  if (!ADMIN_ALERT_EMAIL) return;
  await getResend().emails.send({
    from: FROM,
    to: ADMIN_ALERT_EMAIL,
    subject: `🆕 Novo usuário confirmado — FC Career Hub`,
    html: layout(`
      ${heading("🆕 Novo usuário confirmado")}
      <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
        ${adminRow("Nome", name)}
        ${adminRow("E-mail", userEmail)}
        ${adminRow("Horário", adminTimestamp())}
      </table>
      ${para(`<a href="${BASE_URL}/admin" style="color:#16a34a;">Ver no painel admin →</a>`)}
    `, "#16a34a"),
  });
}

// Alerta: nova assinatura ativada (disparado ao assinar um plano pago)
export async function sendAdminAlertNewSubscription(name: string, userEmail: string, plan: "pro" | "ultra"): Promise<void> {
  if (!ADMIN_ALERT_EMAIL) return;
  const planLabel = plan === "ultra" ? "Ultra ⭐" : "Pro";
  await getResend().emails.send({
    from: FROM,
    to: ADMIN_ALERT_EMAIL,
    subject: `💳 Nova assinatura ${plan === "ultra" ? "Ultra" : "Pro"} — FC Career Hub`,
    html: layout(`
      ${heading("💳 Nova assinatura ativada")}
      <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
        ${adminRow("Plano", planLabel)}
        ${adminRow("Nome", name)}
        ${adminRow("E-mail", userEmail)}
        ${adminRow("Horário", adminTimestamp())}
      </table>
      ${para(`<a href="${BASE_URL}/admin" style="color:#7c3aed;">Ver no painel admin →</a>`)}
    `, "#7c3aed"),
  });
}

// ─── 18. Ticket de suporte (admin) ────────────────────────────────────────────

export async function sendSupportTicketEmail(ticketId: number, userEmail: string | null, description: string, page: string): Promise<void> {
  if (!ADMIN_ALERT_EMAIL) return;
  await getResend().emails.send({
    from: FROM,
    to: ADMIN_ALERT_EMAIL,
    subject: `[Suporte #${ticketId}] Novo ticket — FC Career Hub`,
    html: layout(`
      ${heading(`🎫 Ticket de Suporte #${ticketId}`)}
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding-bottom:16px;">
          <p style="margin:0 0 4px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Usuário</p>
          <p style="margin:0;color:#f1f5f9;font-size:15px;">${userEmail ?? "Anônimo"}</p>
        </td></tr>
        <tr><td style="padding-bottom:16px;">
          <p style="margin:0 0 4px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Página</p>
          <p style="margin:0;color:#f1f5f9;font-size:15px;">${page || "Não informada"}</p>
        </td></tr>
        <tr><td>
          <p style="margin:0 0 8px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Descrição</p>
          <div style="background:#0a0814;border-radius:6px;padding:14px;border-left:3px solid #dc2626;">
            <p style="margin:0;color:#94a3b8;font-size:14px;line-height:1.7;white-space:pre-wrap;">${description}</p>
          </div>
        </td></tr>
      </table>
    `, "#dc2626"),
  });
}
