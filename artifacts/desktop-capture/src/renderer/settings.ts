/**
 * Settings window.
 *
 * The part worth care is the shortcut recorder. A user assigning a combination
 * is pressing keys the page would otherwise act on, so while recording every
 * key event is swallowed, and what lands is the combination itself rather than
 * whatever the browser thinks the keystroke means.
 */

import {
  CAPTURE_ACTIONS,
  DEFAULT_CONFIG,
  DEFAULT_HOTKEYS,
  checkAccelerator,
  findConflicts,
  type AppConfig,
  type CaptureAction,
} from "../shared/capture";

import { checkKey, describeConnect, showConnectButton, keyTail, type ConnectOutcome } from "../shared/connectPlan";

declare global {
  interface Window {
    capture: {
      loadConfig(): Promise<AppConfig>;
      saveConfig(config: AppConfig): Promise<{ ok: boolean; bindings: { action: CaptureAction; state: string; accelerator: string }[] }>;
      listWindows(): Promise<{ windows: { name: string; id: string }[]; suggested: string }>;
      applyAccount(patch: Record<string, string>): Promise<{ ok: boolean }>;
      connect(apiBaseUrl: string, token: string): Promise<
        { ok: true; careers: { id: string; clubName: string; game: "pes" | "eafc" }[] } | { ok: false; status: number | null; kind: "network" | "timeout" | "http" }
      >;
      listSeasons(apiBaseUrl: string, token: string, careerId: string): Promise<{ id: string; label: string }[]>;
      isAvailable(accelerator: string): Promise<boolean>;
      makeBorderless(title: string): Promise<{ ok: boolean; reason?: string; width?: number; height?: number }>;
      testSounds(volume: number): Promise<void>;
    };
  }
}

const LABELS: Record<CaptureAction, { title: string; hint: string }> = {
  capture:     { title: "Salvar a tela",      hint: "Um só atalho para todas: reconhece a tela (escalação, desempenho, fim de jogo, eventos) e salva no lugar certo" },
  kickoff:     { title: "Abrir partida",      hint: "Na tela de escalação — lê competição, adversário, mando e os 11" },
  playerStats: { title: "Ler jogador",        hint: "Na tela de desempenho de um jogador — repita para cada um" },
  matchStats:  { title: "Ler fim de jogo",    hint: "Na tela de estatísticas finais — placar e números da partida" },
  matchEvents: { title: "Ler eventos",        hint: "Na linha do tempo do fim de jogo — gols, assistências e substituições" },
  gamePlan:    { title: "Ler plano de jogo",  hint: "PES: no Plano de jogo antes da partida — as duas escalações com overall" },
  playerRatings: { title: "Ler pontuação",    hint: "PES: na Pontuação dos jogadores do fim de jogo — nomes completos e notas" },
  register:    { title: "Registrar partida",  hint: "Fecha o rascunho e envia" },
  discard:     { title: "Descartar rascunho", hint: "Joga fora o que foi capturado" },
  showDraft:   { title: "Ver rascunho",       hint: "Mostra o que já foi lido até agora" },
  toggleOverlay: { title: "Abrir o app por cima", hint: "Notícias, elenco, tabela — sem minimizar o jogo" },
  generateNews:  { title: "Gerar notícia",         hint: "Abre o criador de notícias sobre o jogo" },
  screenshot:    { title: "Guardar print",         hint: "Salva o momento na galeria da partida (até 7)" },
  openChats:     { title: "Abrir conversas",       hint: "Diretoria, comissão técnica e gestor de transferências" },
  openGoals:     { title: "Abrir metas",           hint: "Define as metas da temporada com a comissão técnica" },
  toggleAuto:    { title: "Modo automático",       hint: "Liga e desliga o registro automático sem sair do jogo" },
  borderless:    { title: "Jogo sem bordas",       hint: "Tira a borda da janela do jogo e estica até o monitor, para o overlay aparecer" },
};

let config: AppConfig = { ...DEFAULT_CONFIG, hotkeys: { ...DEFAULT_HOTKEYS } };
let recording: CaptureAction | null = null;

/**
 * The career and season the saved config asked for.
 *
 * Their <select>s start empty and are filled once the lists arrive, so reading
 * the form before then returns "" — and that blank was overwriting the stored
 * choice on every open, leaving the window asking the user to pick a career
 * they had already picked. Held separately until the options exist.
 */
let desiredCareerId = "";
let desiredSeasonId = "";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ── Shortcut recorder ────────────────────────────────────────────────────────

/**
 * Turns a keydown into an Electron accelerator.
 *
 * Reads `event.code` rather than `event.key` for letters and digits: `key`
 * carries the character the modifiers produce, so Alt+2 arrives as "@" on some
 * layouts and the user would see a shortcut they cannot type back.
 */
function acceleratorFrom(e: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Control");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");

  const code = e.code;
  let key: string | null = null;

  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
  else if (/^Numpad[0-9]$/.test(code)) key = `num${code.slice(6)}`;
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code;
  else if (code === "Space") key = "Space";
  else if (code === "Enter") key = "Return";
  else if (code === "Tab") key = "Tab";
  else if (code === "Backspace") key = "Backspace";
  else if (code === "Delete") key = "Delete";
  else if (code === "Insert") key = "Insert";
  else if (code === "Home") key = "Home";
  else if (code === "End") key = "End";
  else if (code === "PageUp") key = "PageUp";
  else if (code === "PageDown") key = "PageDown";
  else if (code.startsWith("Arrow")) key = code.slice(5);

  // A modifier on its own is not a shortcut yet — the user is still holding
  // keys down. Returning null keeps the recorder open rather than saving
  // "Alt" as the binding.
  if (!key) return null;

  return [...mods, key].join("+");
}

function stopRecording(): void {
  recording = null;
  render();
}

function onRecordingKeyDown(e: KeyboardEvent): void {
  if (!recording) return;
  e.preventDefault();
  e.stopPropagation();

  if (e.code === "Escape") { stopRecording(); return; }

  const accel = acceleratorFrom(e);
  if (!accel) return;

  const check = checkAccelerator(accel);
  if (!check.ok) {
    // Show why, but stay in recording mode so the user can simply try again
    // without clicking the button a second time.
    showKeyProblem(reasonText(check.reason, accel));
    return;
  }

  config.hotkeys[recording] = accel;
  recording = null;
  showKeyProblem("");
  render();
  void warnIfTaken(accel);
}

function reasonText(reason: string | undefined, accel: string): string {
  switch (reason) {
    case "needs-modifier":
      return `"${accel}" sozinho pegaria a tecla no sistema inteiro — inclusive enquanto você digita. Adicione Alt, Ctrl ou Shift.`;
    case "modifier-only":
      return "Segure o modificador e pressione também uma tecla normal.";
    case "unknown-key":
      return `Essa tecla não pode ser usada como atalho global.`;
    default:
      return "Combinação inválida.";
  }
}

/** Warns about a combination another program already owns, before saving. */
async function warnIfTaken(accel: string): Promise<void> {
  try {
    const free = await window.capture.isAvailable(accel);
    if (!free) {
      showKeyProblem(`"${accel}" parece já estar em uso por outro programa. Você pode salvar mesmo assim, mas talvez não funcione.`);
    }
  } catch { /* the probe is advisory */ }
}

function showKeyProblem(text: string): void {
  const el = $<HTMLParagraphElement>("keyProblems");
  el.textContent = text;
  el.hidden = !text;
}

// ── Render ───────────────────────────────────────────────────────────────────

function render(): void {
  const conflicts = new Set(findConflicts(config.hotkeys).flat());
  const host = $<HTMLDivElement>("keys");
  host.textContent = "";

  for (const action of CAPTURE_ACTIONS) {
    const accel = config.hotkeys[action] ?? "";
    const meta = LABELS[action];

    const row = document.createElement("div");
    row.className = "key-row";

    const left = document.createElement("div");
    const title = document.createElement("div");
    title.className = "key-label";
    title.textContent = meta.title;
    const hint = document.createElement("div");
    hint.className = "key-hint";
    hint.textContent = meta.hint;
    left.append(title, hint);

    const btn = document.createElement("button");
    btn.className = "key-btn";
    if (recording === action) {
      btn.classList.add("recording");
      btn.textContent = "Pressione…";
    } else if (!accel) {
      btn.classList.add("empty");
      btn.textContent = "sem atalho";
    } else {
      btn.textContent = accel;
      if (conflicts.has(action)) btn.classList.add("conflict");
    }
    btn.addEventListener("click", () => {
      recording = recording === action ? null : action;
      showKeyProblem("");
      render();
    });

    const clear = document.createElement("button");
    clear.className = "clear-btn";
    clear.title = "Remover atalho";
    clear.textContent = "×";
    clear.addEventListener("click", () => {
      config.hotkeys[action] = "";
      recording = null;
      render();
    });

    row.append(left, btn, clear);
    host.append(row);
  }

  if (conflicts.size > 0) {
    showKeyProblem("Duas ações estão com o mesmo atalho. Só uma delas vai funcionar.");
  }

  $<HTMLButtonElement>("save").disabled = conflicts.size > 0;
}

function readForm(): void {
  config.apiBaseUrl = $<HTMLInputElement>("apiBaseUrl").value.trim().replace(/\/+$/, "");
  config.deviceToken = $<HTMLInputElement>("deviceToken").value.trim();
  // Only trust the selects once they actually hold options; before that an
  // empty value means "not loaded yet", not "nothing chosen".
  const careerEl = $<HTMLSelectElement>("careerId");
  const seasonEl = $<HTMLSelectElement>("seasonId");
  const windowEl = $<HTMLSelectElement>("gameWindow");
  // Only once the list has loaded: an empty select before that means "not
  // loaded yet", not "the whole screen".
  if (windowEl.options.length > 1 || windowEl.value) config.gameWindow = windowEl.value;
  const gameEl = $<HTMLSelectElement>("game");
  if (gameEl.value === "pes" || gameEl.value === "eafc") config.game = gameEl.value;
  if (careerEl.value) {
    config.careerId = careerEl.value;
    desiredCareerId = careerEl.value;
    // Carried along with the career rather than typed: the readers need the
    // club's name to tell which crest on the team sheet is the user's, and a
    // name the user retyped by hand would not match the career's.
    const chosen = careerEl.selectedOptions[0];
    if (chosen?.dataset.clubName) config.clubName = chosen.dataset.clubName;
    // The career decides the game: PES careers are read with the PES readers.
    const careerGame = chosen?.dataset.game;
    if (careerGame === "pes" || careerGame === "eafc") {
      config.game = careerGame;
      gameEl.value = careerGame;
    }
  }
  if (seasonEl.value) { config.seasonId = seasonEl.value; desiredSeasonId = seasonEl.value; }
  config.confirmBeforeRegister = $<HTMLInputElement>("confirmBeforeRegister").checked;
  config.soundOnCapture = $<HTMLInputElement>("soundOnCapture").checked;
  config.soundVolume = Number($<HTMLInputElement>("soundVolume").value);
  config.launchAtLogin = $<HTMLInputElement>("launchAtLogin").checked;
  config.automatic = $<HTMLInputElement>("automatic").checked;
}

function writeForm(): void {
  $<HTMLInputElement>("apiBaseUrl").value = config.apiBaseUrl;
  $<HTMLInputElement>("deviceToken").value = config.deviceToken;
  $<HTMLSelectElement>("game").value = config.game;
  void refreshWindows();
  $<HTMLInputElement>("confirmBeforeRegister").checked = config.confirmBeforeRegister;
  $<HTMLInputElement>("soundOnCapture").checked = config.soundOnCapture;
  $<HTMLInputElement>("soundVolume").value = String(config.soundVolume);
  $<HTMLInputElement>("launchAtLogin").checked = config.launchAtLogin;
  $<HTMLInputElement>("automatic").checked = config.automatic;
  render();
}

function setStatus(text: string, tone: "ok" | "bad" | "" = ""): void {
  const el = $<HTMLSpanElement>("status");
  el.textContent = text;
  el.style.color = tone === "ok" ? "var(--accent)" : tone === "bad" ? "var(--danger)" : "var(--muted)";
}

// ── Career and season lists ──────────────────────────────────────────────────

function fillSelect(
  id: string,
  items: { value: string; label: string; clubName?: string; game?: string }[],
  selected: string,
  placeholder: string,
): void {
  const el = $<HTMLSelectElement>(id);
  el.textContent = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = placeholder;
  el.append(first);
  for (const item of items) {
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    // Kept on the option so readForm can take the club's name straight from
    // whatever the user picked, without a second lookup that could disagree.
    if (item.clubName) opt.dataset.clubName = item.clubName;
    if (item.game) opt.dataset.game = item.game;
    if (item.value === selected) opt.selected = true;
    el.append(opt);
  }
}

/**
 * Lists the windows open right now.
 *
 * Titles, not ids: an id changes every time the game restarts, and a setting
 * that silently stops working after a reboot is worse than no setting.
 */
async function refreshWindows(): Promise<void> {
  try {
    const { windows, suggested } = await window.capture.listWindows();
    const chosen = config.gameWindow || suggested;
    fillSelect(
      "gameWindow",
      windows.map((w) => ({ value: w.name, label: w.name })),
      chosen,
      "A tela inteira",
    );
    // A suggestion is only applied when nothing was chosen before, so it can
    // never quietly overwrite what the user picked.
    if (!config.gameWindow && suggested) config.gameWindow = suggested;
  } catch { /* the list is a convenience; the screen still works */ }
}

/**
 * Shows an outcome under the key field.
 *
 * Under the field, not only in the footer: the footer is off the bottom of a
 * long window, and an outcome nobody can see is the same as no outcome.
 */
function setConnectStatus(tone: "ok" | "bad" | "warn" | "", text: string): void {
  const el = $<HTMLParagraphElement>("connectStatus");
  el.textContent = text;
  el.className = tone;
  el.hidden = !text;
}

/**
 * Connects to the account — only when the user says so.
 *
 * It used to run when the key field lost focus, which a person who has just
 * pasted a key has no reason to know about, so a good key looked like it did
 * nothing. `silent` is for the one automatic case that is not a surprise: the
 * window opening with a key already saved.
 */
async function connect(opts: { silent?: boolean } = {}): Promise<void> {
  readForm();
  const button = $<HTMLButtonElement>("connect");

  const check = checkKey($<HTMLInputElement>("deviceToken").value);
  if (!check.ok) {
    setConnectStatus("bad", check.message);
    return;
  }
  if (!config.apiBaseUrl) {
    setConnectStatus("bad", "Preencha o endereço do site.");
    return;
  }
  // What goes to the server is the cleaned key, and the field is brought to
  // match: otherwise the next Save would store the pasted newline.
  config.deviceToken = check.key;
  $<HTMLInputElement>("deviceToken").value = check.key;

  button.disabled = true;
  button.textContent = "Conectando…";
  setConnectStatus("", "");
  try {
    const result = await window.capture.connect(config.apiBaseUrl, config.deviceToken);
    const outcome: ConnectOutcome = result.ok
      ? { ok: true, careers: result.careers.length, tail: keyTail(config.deviceToken) }
      : { ok: false, status: result.status, kind: result.kind };
    const msg = describeConnect(outcome);

    if (result.ok) {
      // Put to work at once, before anything else can go wrong. This was the
      // gap: the key was tested here and then left unsaved, while the program
      // went on using the old one — so "Conectado" sat on screen over a
      // program that was still refused.
      await window.capture.applyAccount({ apiBaseUrl: config.apiBaseUrl, deviceToken: config.deviceToken });
      fillSelect(
        "careerId",
        result.careers.map((c) => ({ value: c.id, label: `${c.clubName || c.id} · ${c.game === "pes" ? "PES" : "EA FC"}`, clubName: c.clubName, game: c.game })),
        desiredCareerId,
        "Escolha uma carreira",
      );
      config.careerId = $<HTMLSelectElement>("careerId").value;
      await refreshSeasons();
      await applySelection();
    } else {
      // A failed connection leaves the lists as they were — not emptied, since
      // the saved choice would then be lost on the next Save.
    }
    // A silent attempt (the window opening with a key already saved) stays
    // quiet when it works, and speaks when it does not.
    if (!(opts.silent && msg.tone === "ok")) setConnectStatus(msg.tone, msg.text);
    else setConnectStatus("ok", msg.text);
  } finally {
    button.disabled = false;
    button.textContent = "Conectar";
  }
}

/** The career and season currently chosen, put to work at once. */
async function applySelection(): Promise<void> {
  readForm();
  // What the selects SHOW, not what the form remembered. When the saved season
  // is no longer on the list the select reads "Escolha uma temporada", and
  // sending the remembered id would leave the program on a season the user can
  // see is not chosen — and fail at the end of the next match.
  const careerId = $<HTMLSelectElement>("careerId").value;
  const seasonId = $<HTMLSelectElement>("seasonId").value;
  await window.capture.applyAccount({ careerId, seasonId, clubName: careerId ? (config.clubName ?? "") : "", game: config.game });
}

async function refreshSeasons(): Promise<void> {
  readForm();
  if (!config.careerId) {
    fillSelect("seasonId", [], "", "Escolha a carreira primeiro");
    return;
  }
  try {
    const seasons = await window.capture.listSeasons(config.apiBaseUrl, config.deviceToken, config.careerId);
    fillSelect("seasonId", seasons.map((s) => ({ value: s.id, label: s.label || s.id })), desiredSeasonId, "Escolha uma temporada");
    config.seasonId = $<HTMLSelectElement>("seasonId").value;
  } catch {
    setConnectStatus("bad", "Conectou, mas não consegui listar as temporadas. Tente de novo.");
  }
}

// ── Wiring ───────────────────────────────────────────────────────────────────

async function save(): Promise<void> {
  readForm();
  setStatus("Salvando…");
  const result = await window.capture.saveConfig(config);
  if (!result.ok) { setStatus("Não foi possível salvar.", "bad"); return; }

  const failed = result.bindings.filter((b) => b.state === "taken" && b.accelerator);
  if (failed.length > 0) {
    setStatus("Salvo, mas alguns atalhos não foram aceitos.", "bad");
    showKeyProblem(
      `O sistema recusou ${failed.map((f) => `"${f.accelerator}"`).join(", ")} — ` +
      "provavelmente outro programa já usa essa combinação. Escolha outra.",
    );
    return;
  }
  showKeyProblem("");
  setStatus("Salvo.", "ok");
  setTimeout(() => setStatus(""), 2500);
}

window.addEventListener("keydown", onRecordingKeyDown, true);
window.addEventListener("blur", () => { if (recording) stopRecording(); });

$<HTMLButtonElement>("refreshWindows").addEventListener("click", () => { void refreshWindows(); });

// Plays at the slider's CURRENT value, before anything is saved: the whole point
// of dragging a volume control is to hear it, and having to save between each
// try would make that unusable.
$<HTMLButtonElement>("testSounds").addEventListener("click", () => {
  void window.capture.testSounds(Number($<HTMLInputElement>("soundVolume").value));
});

/**
 * Said here as well as on the heads-up display.
 *
 * The user pressing this button is looking at this window, and the card is
 * drawn on whichever screen the game is on — which, with a second monitor, is
 * not the one being read.
 */
$<HTMLButtonElement>("makeBorderless").addEventListener("click", () => {
  void (async () => {
    const title = $<HTMLSelectElement>("gameWindow").value;
    if (!title) {
      setStatus("Escolha a janela do jogo primeiro.", "bad");
      return;
    }
    setStatus("Tirando as bordas…");
    const result = await window.capture.makeBorderless(title);
    if (result.ok) {
      setStatus(`Pronto — a janela ocupa ${result.width}×${result.height}.`, "ok");
    } else if (result.reason === "not-found") {
      setStatus("Não encontrei essa janela. O jogo está aberto e em 'Janela'?", "bad");
    } else {
      setStatus("Não consegui tirar as bordas. Veja o diagnóstico na bandeja.", "bad");
    }
  })();
});
$<HTMLButtonElement>("save").addEventListener("click", () => void save());
$<HTMLButtonElement>("reset").addEventListener("click", () => {
  config.hotkeys = { ...DEFAULT_HOTKEYS };
  recording = null;
  showKeyProblem("");
  render();
});
const keyEl = $<HTMLInputElement>("deviceToken");
const connectEl = $<HTMLButtonElement>("connect");

// The button exists once there is a key to connect with, and not before.
const syncConnectButton = (): void => { connectEl.hidden = !showConnectButton(keyEl.value); };
keyEl.addEventListener("input", () => {
  syncConnectButton();
  // The old result described the old key.
  setConnectStatus("", "");
});
keyEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); void connect(); }
});
connectEl.addEventListener("click", () => void connect());
// A changed address means the last result no longer applies; say what to do.
$<HTMLInputElement>("apiBaseUrl").addEventListener("input", () => {
  if (showConnectButton(keyEl.value)) setConnectStatus("warn", "Endereço alterado — clique em Conectar.");
});
$<HTMLSelectElement>("careerId").addEventListener("change", () => void (async () => {
  await refreshSeasons();
  await applySelection();
})());
$<HTMLSelectElement>("seasonId").addEventListener("change", () => void applySelection());

void (async () => {
  config = await window.capture.loadConfig();
  desiredCareerId = config.careerId;
  desiredSeasonId = config.seasonId;
  writeForm();
  syncConnectButton();
  if (config.deviceToken) void connect({ silent: true });
})();
