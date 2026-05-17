import { Resend } from "resend";

function getResend(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    throw new Error("RESEND_API_KEY is not configured. Email sending is unavailable.");
  }
  return new Resend(key);
}

const FROM = process.env.RESEND_FROM_EMAIL ?? "noreply@fccareerhub.com";
const ADMIN_EMAIL = process.env.RESEND_ADMIN_EMAIL ?? "admin@fccareerhub.com";
const BASE_URL = process.env.PUBLIC_BASE_URL ?? "https://fccareerhub.com";

export async function sendVerificationEmail(
  email: string,
  name: string,
  token: string,
): Promise<void> {
  const link = `${BASE_URL}/verify-email?token=${token}`;
  await getResend().emails.send({
    from: FROM,
    to: email,
    subject: "Confirme seu e-mail — FC Career Hub",
    html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#0f172a;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#1e293b;border-radius:12px;overflow:hidden;border:1px solid #334155;">
        <tr>
          <td style="background:linear-gradient(135deg,#16a34a,#15803d);padding:32px 40px;text-align:center;">
            <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">⚽ FC Career Hub</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:40px;">
            <p style="color:#94a3b8;font-size:14px;margin:0 0 8px;">Olá, <strong style="color:#f1f5f9;">${name}</strong></p>
            <h2 style="color:#f1f5f9;font-size:20px;font-weight:600;margin:0 0 16px;">Confirme seu endereço de e-mail</h2>
            <p style="color:#94a3b8;font-size:15px;line-height:1.6;margin:0 0 28px;">
              Clique no botão abaixo para confirmar seu e-mail e ativar sua conta. O link expira em <strong style="color:#f1f5f9;">24 horas</strong>.
            </p>
            <table cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
              <tr>
                <td style="background:#16a34a;border-radius:8px;">
                  <a href="${link}" style="display:inline-block;padding:14px 32px;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none;">Confirmar e-mail</a>
                </td>
              </tr>
            </table>
            <p style="color:#64748b;font-size:13px;margin:0 0 8px;">Se o botão não funcionar, copie e cole o link abaixo:</p>
            <p style="background:#0f172a;border-radius:6px;padding:12px;color:#94a3b8;font-size:12px;word-break:break-all;margin:0 0 24px;">${link}</p>
            <p style="color:#64748b;font-size:12px;margin:0;">Se você não criou uma conta, ignore este e-mail.</p>
          </td>
        </tr>
        <tr>
          <td style="background:#0f172a;padding:20px 40px;text-align:center;border-top:1px solid #1e293b;">
            <p style="color:#475569;font-size:12px;margin:0;">FC Career Hub · fccareerhub.com</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  });
}

export async function sendPasswordResetEmail(
  email: string,
  name: string,
  token: string,
): Promise<void> {
  const link = `${BASE_URL}/reset-password?token=${token}`;
  await getResend().emails.send({
    from: FROM,
    to: email,
    subject: "Redefinir senha — FC Career Hub",
    html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#0f172a;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#1e293b;border-radius:12px;overflow:hidden;border:1px solid #334155;">
        <tr>
          <td style="background:linear-gradient(135deg,#1d4ed8,#1e40af);padding:32px 40px;text-align:center;">
            <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">⚽ FC Career Hub</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:40px;">
            <p style="color:#94a3b8;font-size:14px;margin:0 0 8px;">Olá, <strong style="color:#f1f5f9;">${name}</strong></p>
            <h2 style="color:#f1f5f9;font-size:20px;font-weight:600;margin:0 0 16px;">Redefinição de senha solicitada</h2>
            <p style="color:#94a3b8;font-size:15px;line-height:1.6;margin:0 0 28px;">
              Recebemos uma solicitação para redefinir a senha da sua conta. Clique no botão abaixo para criar uma nova senha. O link expira em <strong style="color:#f1f5f9;">1 hora</strong>.
            </p>
            <table cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
              <tr>
                <td style="background:#1d4ed8;border-radius:8px;">
                  <a href="${link}" style="display:inline-block;padding:14px 32px;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none;">Redefinir senha</a>
                </td>
              </tr>
            </table>
            <p style="color:#64748b;font-size:13px;margin:0 0 8px;">Se o botão não funcionar, copie e cole o link abaixo:</p>
            <p style="background:#0f172a;border-radius:6px;padding:12px;color:#94a3b8;font-size:12px;word-break:break-all;margin:0 0 24px;">${link}</p>
            <p style="color:#64748b;font-size:12px;margin:0;">Se você não solicitou isso, ignore este e-mail — sua senha não será alterada.</p>
          </td>
        </tr>
        <tr>
          <td style="background:#0f172a;padding:20px 40px;text-align:center;border-top:1px solid #1e293b;">
            <p style="color:#475569;font-size:12px;margin:0;">FC Career Hub · fccareerhub.com</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  });
}

export async function sendSupportTicketEmail(
  ticketId: number,
  userEmail: string | null,
  description: string,
  page: string,
): Promise<void> {
  await getResend().emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `[Suporte #${ticketId}] Novo ticket — FC Career Hub`,
    html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#0f172a;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#1e293b;border-radius:12px;overflow:hidden;border:1px solid #334155;">
        <tr>
          <td style="background:linear-gradient(135deg,#dc2626,#b91c1c);padding:24px 40px;">
            <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">🎫 Novo Ticket de Suporte</h1>
            <p style="margin:4px 0 0;color:#fca5a5;font-size:13px;">FC Career Hub — Ticket #${ticketId}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:32px 40px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="padding-bottom:20px;">
                  <p style="margin:0 0 4px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Usuário</p>
                  <p style="margin:0;color:#f1f5f9;font-size:15px;">${userEmail ?? "Anônimo"}</p>
                </td>
              </tr>
              <tr>
                <td style="padding-bottom:20px;">
                  <p style="margin:0 0 4px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Página</p>
                  <p style="margin:0;color:#f1f5f9;font-size:15px;">${page || "Não informada"}</p>
                </td>
              </tr>
              <tr>
                <td>
                  <p style="margin:0 0 8px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Descrição</p>
                  <div style="background:#0f172a;border-radius:8px;padding:16px;border-left:3px solid #dc2626;">
                    <p style="margin:0;color:#94a3b8;font-size:14px;line-height:1.7;white-space:pre-wrap;">${description}</p>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background:#0f172a;padding:16px 40px;text-align:center;border-top:1px solid #1e293b;">
            <p style="color:#475569;font-size:12px;margin:0;">FC Career Hub · Painel Admin</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  });
}
