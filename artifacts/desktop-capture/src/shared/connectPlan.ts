/**
 * Connecting the program to the account, and saying what happened.
 *
 * It used to connect on its own, when the key field LOST FOCUS — which is not
 * something a person pasting a key knows to do — and a failure was reported in
 * the footer bar, which on a long settings window is off the bottom of the
 * screen. So a user could paste a perfectly good key and see nothing at all.
 *
 * Connecting is now a button, and every outcome has a sentence. These are the
 * decisions behind it, kept apart so each can be checked without a window:
 * a key pasted with a trailing newline, or the wrong kind of key altogether,
 * are the commonest reasons it would not connect, and neither looks like a
 * problem from the chair.
 */

export const KEY_PREFIX = "fchd_";

export type KeyCheck =
  | { ok: true; key: string }
  | { ok: false; reason: "empty" | "not-a-device-key" | "looks-like-a-session" | "has-spaces"; message: string };

/**
 * Cleans what was pasted and checks it is the right kind of thing.
 *
 * Whitespace at either end is removed — copying from a web page routinely drags
 * a newline or a space along, and the server compares the key exactly, so it
 * would answer "invalid" for a key that is correct. Surrounding quotes go too,
 * for a key copied out of a JSON snippet.
 */
export function checkKey(raw: string): KeyCheck {
  const key = String(raw ?? "").trim().replace(/^["'`]+|["'`]+$/g, "").trim();

  if (!key) {
    return { ok: false, reason: "empty", message: "Cole a chave do dispositivo primeiro." };
  }
  // A JWT — what the website itself uses to keep you signed in — is the wrong
  // thing to paste here, and the most likely wrong thing: it is also long, and
  // also copied from the same browser.
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./.test(key)) {
    return {
      ok: false, reason: "looks-like-a-session",
      message: "Isto é uma sessão do navegador, não a chave do dispositivo. Gere a chave em Configurações da carreira → Programa de captura.",
    };
  }
  if (/\s/.test(key)) {
    return {
      ok: false, reason: "has-spaces",
      message: "A chave tem espaços no meio. Copie de novo, sem quebrar a linha.",
    };
  }
  if (!key.startsWith(KEY_PREFIX)) {
    return {
      ok: false, reason: "not-a-device-key",
      message: `A chave do dispositivo começa com “${KEY_PREFIX}”. Confira se copiou a chave certa.`,
    };
  }
  return { ok: true, key };
}

/**
 * The last characters of a key, to tell two of them apart.
 *
 * A user who has generated several keys cannot tell from the program which one
 * it holds, and the site lists them by their ending. Showing the same ending
 * on both sides turns "is it the right key?" from a guess into a comparison.
 * Four characters of a 40-character random key identify nothing about it.
 */
export function keyTail(key: string): string {
  const k = String(key ?? "").trim();
  return k.length >= 8 ? `…${k.slice(-4)}` : "";
}

export type ConnectOutcome =
  | { ok: true; careers: number; tail?: string }
  | { ok: false; status: number | null; kind: "network" | "timeout" | "http" };

export interface ConnectMessage {
  tone: "ok" | "bad" | "warn";
  text: string;
}

/** One plain sentence per outcome, naming what to change. */
export function describeConnect(o: ConnectOutcome): ConnectMessage {
  if (o.ok) {
    // "Já está valendo" is the point. Connecting used to test the key in the
    // field while the program kept using the one saved earlier, so a revoked
    // key stayed in use after a good one had been pasted and "connected".
    const using = o.tail ? ` Chave ${o.tail} em uso.` : " Já está valendo.";
    return o.careers > 0
      ? { tone: "ok", text: `Conectado — ${o.careers} ${o.careers === 1 ? "carreira encontrada" : "carreiras encontradas"}.${using}` }
      : { tone: "warn", text: `Conectado, mas esta conta não tem nenhuma carreira ainda. Crie uma no site.${using}` };
  }
  if (o.kind === "timeout") {
    return { tone: "bad", text: "O servidor demorou demais. Confira a internet e o endereço do site." };
  }
  if (o.kind === "network") {
    return { tone: "bad", text: "Não consegui falar com o servidor. Confira o endereço do site e a internet." };
  }
  switch (o.status) {
    case 401:
      return { tone: "bad", text: "Chave não reconhecida — pode estar errada ou ter sido revogada. Gere outra no site." };
    case 403:
      return { tone: "bad", text: "Esta chave não tem permissão para isto. Gere outra no site." };
    case 404:
      return { tone: "bad", text: "Endereço não encontrado. Confira o endereço do site." };
    case 429:
      return { tone: "warn", text: "Muitas tentativas seguidas. Espere um minuto e tente de novo." };
    default:
      if (o.status != null && o.status >= 500) {
        return { tone: "bad", text: `O servidor está com problema (erro ${o.status}). Tente de novo em instantes.` };
      }
      return { tone: "bad", text: `O servidor recusou a conexão${o.status != null ? ` (erro ${o.status})` : ""}.` };
  }
}

/**
 * Whether the button should be there at all.
 *
 * Shown as soon as there is something to connect with, and gone when there is
 * not: a button that can do nothing is a button asking to be clicked for no
 * result, which is the failure this replaces.
 */
export function showConnectButton(rawKey: string): boolean {
  return String(rawKey ?? "").trim().length > 0;
}
