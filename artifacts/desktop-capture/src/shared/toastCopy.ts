/**
 * What the heads-up display says.
 *
 * Separated from the renderer because BOTH processes need it. The main process
 * decides what happened and therefore which message to raise; the renderer only
 * draws it. While this lived in the renderer, the main process could not name a
 * message without importing a module that touches `document` at load.
 *
 * Each message says what was READ rather than that something was read.
 * "Escalação lida" alone leaves the user wondering whether it got the right
 * match, and checking means leaving the game.
 */

import type { SoundCue } from "./soundCues";

export type ToastKind = "ok" | "warn" | "error" | "info" | "busy";

export interface Toast {
  kind: ToastKind;
  icon: string;
  title: string;
  detail?: string;
  hint?: string;
  /** Shown on the right, e.g. "3/7" for the screenshot gallery. */
  count?: string;
  /**
   * Toasts sharing a channel replace one another, so an action fired
   * repeatedly keeps one card instead of a column of them.
   */
  channel?: string;
  /** Milliseconds. 0 keeps it until something replaces or clears it. */
  ttl?: number;
  /**
   * The sound this card makes. Absent means "by kind" (see `soundFor`): errors
   * and warnings are always audible, everything else silent. `null` forces
   * silence on a card that would otherwise make one.
   */
  sound?: SoundCue | null;
}




/**
 * The vocabulary, in one place.
 *
 * Each says what was read rather than that something was read — "Escalação
 * lida" alone leaves the user wondering whether it got the right match, and
 * checking means leaving the game.
 */
/**
 * As many warnings as fit on a card, and a count for the rest.
 *
 * A card is read in a glance between matches, so three is the limit — but the
 * number of the others is kept, because "e mais 2" is the difference between
 * a note and something worth opening the draft for.
 */
function firstWarnings(warnings: string[], max = 3): string {
  // One per line, not run together: two sentences glued with a space read as one
  // ("…evento cortado O placar diz…"), and the card is read in a glance.
  const shown = warnings.slice(0, max).join("\n");
  const rest = warnings.length - max;
  return rest > 0 ? `${shown}\n(e mais ${rest})` : shown;
}

export const toasts = {
  /**
   * One channel per KIND of screen, not one for capturing in general.
   *
   * Sharing a channel made each read erase the one before it, so a sequence —
   * which is exactly what automatic mode produces — confirmed only whatever
   * came last. The kick-off card has to survive long enough to be read even
   * if the table is captured straight after it.
   */
  reading: (what: string, auto = false): Toast => ({
    kind: "busy", icon: "◴",
    // Automatic mode says so. A card that appears with nobody having pressed a
    // key is either the feature working or something misfiring, and the user
    // cannot tell which unless it names itself.
    title: auto ? `Tela reconhecida — lendo ${what}…` : `Lendo ${what}…`,
    ...(auto ? { hint: "Modo automático" } : {}),
    channel: "cap:reading", ttl: 0, sound: "started",
  }),

  /** Names the fixture, because "lida" alone does not say whether it got the
   *  right match — and checking means leaving the game. */
  kickoff: (home: string, away: string, venue: string, players: number): Toast => ({
    kind: "ok", icon: "⚽", title: "Início de partida registrado",
    detail: `${home} × ${away}`,
    hint: `${venue === "casa" ? "Em casa" : "Fora de casa"} · ${players} jogadores lidos`,
    channel: "cap:kickoff", sound: "done",
  }),

  gamePlan: (club: string, formation: string, starters: number): Toast => ({
    kind: "ok", icon: "▦", title: "Escalação registrada",
    detail: `${club} · ${formation}`,
    hint: `${starters} titulares`,
    channel: "cap:gamePlan", sound: "done",
  }),

  /**
   * What a performance screen gave.
   *
   * Two different things arrive together in PES: every rating on the page, and
   * the detail of the one highlighted player. Saying only "jogador registrado"
   * hides which of the two happened, and the user is stepping through a squad
   * — they need to know the detail landed on the man they were looking at.
   */
  players: (detailFor: string, ratingsRead: number, total: number): Toast => ({
    kind: "ok", icon: "👤",
    title: detailFor ? `Desempenho de ${detailFor}` : "Notas registradas",
    detail: ratingsRead > 0
      ? `${ratingsRead} ${ratingsRead === 1 ? "nota lida" : "notas lidas"}`
      : undefined,
    count: String(total),
    channel: "cap:players", sound: "done",
  }),

  matchEvents: (goals: number, subs: number, score: string): Toast => ({
    kind: "ok", icon: "⚡", title: "Eventos registrados", detail: score,
    hint: `${goals} ${goals === 1 ? "gol" : "gols"} · ${subs} ${subs === 1 ? "substituição" : "substituições"}`,
    channel: "cap:events", sound: "done",
  }),

  /**
   * `rows` is how many rows were actually read; `to` is the highest position
   * printed. They are not the same number and must not be swapped. Positions
   * skip whenever clubs tie — 21, 21, 23 — so a twenty-team league with one
   * tie ends at 19 and would have been announced as having nineteen teams.
   *
   * Nothing here assumes a league size: Série C has twenty, the Premier
   * League twenty, a Brazilian state cup far fewer.
   */
  /**
   * `rows` is how many rows were read; `to` is the highest position printed.
   * They are not the same number and must not be swapped — positions skip
   * whenever clubs tie (21, 21, 23), so a twenty-team league with one tie ends
   * at 19th.
   *
   * `missing` comes from the competition's known size when there is one, and
   * is null when there is not. Saying how many are left is far more use than
   * a range the user has to subtract in their head, but inventing that number
   * would be worse than staying quiet.
   */
  leagueTable: (
    competition: string, from: number, to: number, rows: number,
    complete: boolean, missing: number | null,
  ): Toast => ({
    kind: "ok", icon: "☰", title: "Tabela registrada",
    detail: competition || "Classificação",
    hint: complete
      ? `${rows} ${rows === 1 ? "time" : "times"}`
      : missing != null && missing > 0
        ? `${from}º ao ${to}º — faltam ${missing}`
        : `${from}º ao ${to}º — role para ler o resto`,
    channel: "cap:table", sound: "done",
  }),

  siderNewMatch: (home: number | null, away: number | null): Toast => ({
    kind: "info", icon: "·", title: "Partida nova acompanhada pelo jogo",
    detail: `Times ${home ?? "?"} x ${away ?? "?"} (números do PES).`,
    channel: "cap:sider",
  }),
  siderFullTime: (score: string): Toast => ({
    kind: "ok", icon: "✓", title: `Fim de jogo: ${score}`,
    hint: "Agora aperte Alt+Q nas telas: eventos, registro individual e estatísticas.",
    channel: "cap:sider", ttl: 9000,
  }),
  siderHeld: (): Toast => ({
    kind: "warn", icon: "!", title: "Falta registrar a partida anterior",
    detail: "Ela está guardada. Alt+0 registra a anterior antes da nova.",
    channel: "cap:sider", ttl: 9000,
  }),
  siderArchived: (): Toast => ({
    kind: "warn", icon: "!", title: "A partida anterior não foi registrada",
    detail: "O rascunho dela foi guardado no computador e uma partida nova começou.",
    channel: "cap:sider", ttl: 9000,
  }),
  fullTime: (score: string): Toast => ({
    kind: "ok", icon: "⏱", title: "Fim de jogo registrado", detail: score, channel: "cap:fullTime", sound: "done",
  }),

  screenshot: (used: number, limit: number): Toast => ({
    kind: "ok", icon: "📸", title: "Print guardado",
    count: `${used}/${limit}`, channel: "shot", sound: "done",
  }),

  screenshotFull: (limit: number): Toast => ({
    kind: "warn", icon: "📸", title: "Galeria cheia",
    detail: `Esta partida já tem ${limit} prints.`,
    hint: "Apague um no app para guardar outro.", channel: "shot",
  }),

  newsOpened: (): Toast => ({
    kind: "info", icon: "📰", title: "Criador de notícias aberto",
    hint: "Alt+F fecha e volta ao jogo.", channel: "news",
  }),

  /** The one that must not be missed: something was read but not resolved. */
  needsReview: (count: number): Toast => ({
    kind: "warn", icon: "!", title: `${count} ${count === 1 ? "jogador não reconhecido" : "jogadores não reconhecidos"}`,
    hint: "Resolva antes de registrar — Alt+9 mostra o rascunho.", channel: "review",
  }),

  /**
   * In automatic mode nothing was pressed, so a failure that says nothing
   * leaves the user believing a screen was recorded when it was not. This is
   * the only sign they get.
   */
  failed: (what: string): Toast => ({
    kind: "error", icon: "×", title: `Não consegui ler ${what}`,
    hint: "Tente de novo com a tela parada.", channel: "cap:failed",
  }),

  notConfigured: (): Toast => ({
    kind: "error", icon: "×", title: "Falta configurar",
    hint: "Abra as configurações pelo ícone na bandeja.", channel: "setup",
  }),

  // ── Readings that did not land ─────────────────────────────────────────────

  /**
   * The capturer returned nothing.
   *
   * On Windows this is what a protected surface or exclusive fullscreen looks
   * like, and it is a different problem from a reader that could not understand
   * the picture — so it gets its own message with its own fix.
   */
  /** Alt+Q took the picture; it waits its turn to be read. */
  queued: (waiting: number): Toast => ({
    kind: "info", icon: "📸", title: "Tela salva",
    detail: waiting > 1 ? `${waiting} na fila` : "Lendo em segundo plano",
    hint: "Já pode ir para a próxima tela.",
    channel: "cap:queue", sound: "started",
  }),

  /** The queue ran dry: every screen taken has been read. */
  queueDone: (count: number, missed = 0): Toast => ({
    kind: missed > 0 ? "warn" : "ok", icon: missed > 0 ? "!" : "✔", title: "Fila concluída",
    detail: (count === 1 ? "1 tela lida" : `${count} telas lidas`)
      + (missed === 0 ? "" : missed === 1 ? " · 1 não reconhecida" : ` · ${missed} não reconhecidas`),
    channel: "cap:queue", sound: "queueDone",
  }),

  /** Registering waits for screens still in the queue. */
  waitingQueue: (left: number): Toast => ({
    kind: "busy", icon: "◴", title: "Terminando a fila antes de registrar…",
    detail: `${left} na fila`,
    channel: "cap:queue", ttl: 0, sound: null,
  }),

  grabFailed: (): Toast => ({
    kind: "error", icon: "×", title: "Não consegui capturar a tela",
    detail: "O Windows bloqueou a captura.",
    hint: "Mude o jogo para 'Janela sem bordas' nas opções de vídeo.", channel: "cap:failed",
  }),

  /** The single key could not tell which screen is up. */
  screenNotRecognised: (): Toast => ({
    kind: "warn", icon: "?", title: "Não reconheci esta tela",
    hint: "Abra a escalação, o desempenho, o fim de jogo ou os eventos e aperte de novo.",
    channel: "cap:reading",
  }),

  /** Recognised, but nothing in this client reads it yet. */
  pesGamePlan: (home: string, away: string, fHome: string, fAway: string): Toast => ({
    kind: "ok", icon: "📋", title: "Escalações registradas",
    detail: `${home || "?"} (${fHome || "?"}) x ${away || "?"} (${fAway || "?"})`,
    hint: "No fim do jogo, salve a Pontuação dos jogadores para completar os nomes cortados.",
    channel: "cap:gamePlan", sound: "done",
  }),
  pesRatings: (players: number): Toast => ({
    kind: "ok", icon: "★", title: "Pontuação dos jogadores registrada",
    hint: `${players} jogadores com nome completo. Se a lista tiver mais gente, role e salve de novo.`,
    channel: "cap:ratings", sound: "done",
  }),
  screenNotReadable: (): Toast => ({
    kind: "info", icon: "·", title: "Reconheci a tela, mas ainda não leio esta",
    channel: "cap:reading",
  }),

  /** The reader understood the picture and said it is not that screen. */
  wrongScreen: (what: string): Toast => ({
    kind: "warn", icon: "?", title: `Esta não parece ser ${what}`,
    hint: "Abra a tela certa e tente de novo.", channel: "cap:failed",
  }),

  /**
   * The server refused the key, and says which kind of refusal.
   *
   * The ending of the key the program holds is named, because a user with
   * several keys — most of them revoked, as the site's list showed — cannot
   * tell which one the program is using, and the cure differs: a revoked key
   * needs replacing, while one that is simply not saved needs saving. The
   * steps are spelled out because the card appears over a game and the place
   * to fix it is not on screen.
   */
  badToken: (code?: string, tail = ""): Toast => ({
    kind: "error", icon: "×",
    title: code === "DEVICE_REVOKED" ? "Esta chave foi revogada" : "Chave do dispositivo não reconhecida",
    detail: tail ? `O programa está usando a chave ${tail}.` : undefined,
    hint: "Gere outra no site. Depois, na bandeja → Configurações, cole e clique em Conectar.",
    channel: "setup", ttl: 16000,
  }),

  /** Only for a refusal the server NAMED as the key's: see `ApiFailure.code`. */
  tokenScope: (): Toast => ({
    kind: "error", icon: "×", title: "Esta chave não pode fazer isso",
    hint: "Gere outra no site — esta é antiga.", channel: "setup", ttl: 11000,
  }),

  /**
   * The season chosen in the settings is not there any more.
   *
   * Says what the career has NOW, so the user can see at a glance that they
   * moved on to a new season in the app — the usual reason — and says the draft
   * was kept, because the worry on seeing a red card at the end of a match is
   * that the match is gone.
   */
  seasonGone: (current: string[]): Toast => ({
    kind: "error", icon: "×", title: "A temporada escolhida não existe mais",
    detail: current.length > 0 ? `Esta carreira tem agora: ${current.slice(-3).join(", ")}` : undefined,
    hint: "Escolha de novo em Configurações e aperte Alt+0. O rascunho foi mantido.",
    channel: "cap:saved", ttl: 16000,
  }),

  /** A 403 that is neither the key's nor a season that has gone: say so plainly. */
  accessDenied: (): Toast => ({
    kind: "error", icon: "×", title: "O servidor recusou esta operação",
    detail: "Confira a carreira e a temporada em Configurações.",
    hint: "O rascunho foi mantido.", channel: "cap:saved", ttl: 14000,
  }),

  offline: (detail: string): Toast => ({
    kind: "error", icon: "×", title: "Sem resposta do servidor", detail,
    hint: "Confira a internet e tente de novo.", channel: "cap:failed",
  }),

  /**
   * The screen was read and held nobody new.
   *
   * Said instead of a confirmation on purpose: "jogador registrado" here would
   * be the one message the user must not trust.
   */
  noPlayersRead: (): Toast => ({
    kind: "warn", icon: "?", title: "Nenhum jogador novo nesta tela",
    hint: "Confira se é a tela de desempenho.", channel: "cap:players",
  }),

  /** Separate from the kick-off confirmation, which expires in two seconds. */
  sideUnknown: (): Toast => ({
    kind: "warn", icon: "!", title: "Não sei se o jogo é em casa ou fora",
    detail: "Não reconheci o seu escudo na tela.",
    hint: "Confirme no app antes de registrar.", channel: "review",
  }),

  // ── The draft ──────────────────────────────────────────────────────────────

  /**
   * A warning outranks "pronto para registrar".
   *
   * The draft has collected warnings since this client was written and nothing
   * ever showed them, so a draft missing a goal looked exactly like a complete
   * one. If anything is off, the card says that instead of a tick.
   */
  draft: (summary: string, complete: boolean, warnings: string[] = []): Toast => ({
    kind: warnings.length > 0 ? "warn" : complete ? "ok" : "info",
    icon: warnings.length > 0 ? "!" : complete ? "✓" : "◷",
    title: "Rascunho da partida", detail: summary,
    ...(warnings.length > 0 ? { hint: firstWarnings(warnings) } : {}),
    channel: "draft", ttl: warnings.length > 0 ? 13000 : 6000,
  }),

  discarded: (): Toast => ({
    kind: "info", icon: "🗑", title: "Rascunho descartado", channel: "draft",
  }),

  // ── Registering ────────────────────────────────────────────────────────────

  registering: (): Toast => ({
    kind: "busy", icon: "◴", title: "Registrando a partida…", channel: "cap:saving", ttl: 0,
  }),

  nothingToRegister: (): Toast => ({
    kind: "warn", icon: "?", title: "Nenhuma partida em andamento",
    hint: "Comece lendo a tela de escalação.", channel: "cap:saved",
  }),

  /** Names what is missing, because that is the only actionable part. */
  draftIncomplete: (missing: string[]): Toast => ({
    kind: "warn", icon: "!", title: "Ainda falta ler alguma coisa",
    detail: `Falta ${missing.join(", ")}.`,
    hint: "Alt+9 mostra o rascunho.", channel: "cap:saved", ttl: 9000,
  }),

  /**
   * Armed, waiting for a second press.
   *
   * The display is click-through, so a confirmation cannot be a button. The
   * key itself is the button: press once to see what is about to be saved,
   * again to save it.
   */
  /**
   * The last moment anything can be fixed, so the doubts belong here.
   *
   * This is the one card the user reads before the match becomes a row in the
   * database. A gap shown afterwards is a correction to make by hand; the same
   * gap shown here is one more capture.
   */
  confirmRegister: (summary: string, warnings: string[] = []): Toast => ({
    kind: warnings.length > 0 ? "warn" : "info",
    icon: warnings.length > 0 ? "!" : "⏎",
    title: "Aperte de novo para registrar", detail: summary,
    ...(warnings.length > 0 ? { hint: firstWarnings(warnings) } : {}),
    channel: "cap:saved", ttl: warnings.length > 0 ? 15000 : 8000,
  }),

  /** Filed, but incomplete: the site keeps it as a draft to be finished there. */
  registeredAsDraft: (summary: string, missing: string[]): Toast => ({
    kind: "warn", icon: "✎", title: "Salvei como rascunho no site",
    detail: summary,
    hint: `Faltou: ${missing.join(", ")}. Abra Partidas no site para completar — tudo o que foi lido já está lá.`,
    channel: "cap:saved", ttl: 15000, sound: "warn",
  }),

  registered: (summary: string, warnings: string[] = [], auto = false): Toast => ({
    kind: warnings.length > 0 ? "warn" : "ok",
    icon: warnings.length > 0 ? "!" : "🏁",
    title: warnings.length > 0 ? "Partida registrada, com ressalvas" : "Partida registrada",
    detail: summary,
    // What the user most needs from automatic mode is proof that it worked, so
    // the card says it was the automatic one — and the warnings, if any, stay.
    ...(warnings.length > 0
      ? { hint: firstWarnings(warnings) }
      : auto ? { hint: "Registrada automaticamente" } : {}),
    channel: "cap:saved",
    ...(warnings.length > 0 ? { ttl: 15000 } : auto ? { ttl: 9000 } : {}),
    // The flourish is for a match saved clean. With ressalvas the "warn" pair
    // plays instead, so the ear says "saved, but look".
    sound: warnings.length > 0 ? "warn" : "registered",
  }),

  /**
   * Automatic mode has a complete draft and is waiting to see if more screens
   * follow before it files the match.
   *
   * Said out loud because the wait is otherwise indistinguishable from nothing
   * happening: the full-time screen arrives while the goals are still to be
   * read, and twenty quiet seconds is what tells the client the user moved on.
   */
  autoArmed: (summary: string, seconds: number): Toast => ({
    kind: "info", icon: "⏳", title: "Rascunho completo",
    detail: summary,
    hint: `Registro automático em ${seconds}s se nada mais for lido.`,
    channel: "auto:armed", ttl: 7000, sound: null,
  }),

  /**
   * Saved, but not everyone was recognised.
   *
   * Said as a warning rather than folded into the success line: these players
   * are simply absent from the match, and the user is the only one who can
   * put them back.
   */
  registeredWithGaps: (summary: string, unresolved: string[]): Toast => ({
    kind: "warn", icon: "!", title: "Partida registrada com falhas",
    detail: summary,
    hint: `Sem reconhecer: ${unresolved.slice(0, 4).join(", ")}${unresolved.length > 4 ? "…" : ""}`,
    channel: "cap:saved", ttl: 12000,
  }),

  /** Said after the match is already saved, so it is a warning, not a failure. */
  screenshotsLost: (n: number): Toast => ({
    kind: "warn", icon: "📸", title: `${n} ${n === 1 ? "print não foi anexado" : "prints não foram anexados"}`,
    hint: "A partida foi registrada normalmente.", channel: "shot", ttl: 9000,
  }),

  gameMismatch: (): Toast => ({
    kind: "error", icon: "×", title: "Jogo diferente do da carreira",
    detail: "A carreira escolhida é de outro jogo, então a partida não foi registrada.",
    hint: "Abra as configurações e escolha a carreira de novo.", channel: "cap:saved", ttl: 11000,
  }),
  squadMissing: (): Toast => ({
    kind: "error", icon: "×", title: "O elenco não está no servidor",
    detail: "Sem ele não dá para saber quem é quem.",
    hint: "Abra o clube no site uma vez e tente de novo.", channel: "cap:saved", ttl: 11000,
  }),

  // ── Automatic mode ─────────────────────────────────────────────────────────

  autoOn: (): Toast => ({
    kind: "ok", icon: "◉", title: "Modo automático ligado",
    detail: "As telas conhecidas serão registradas sozinhas.",
    hint: "Alt+A desliga.", channel: "auto", ttl: 5000, sound: "autoOn",
  }),

  autoOff: (): Toast => ({
    kind: "info", icon: "○", title: "Modo automático desligado",
    hint: "Os atalhos continuam funcionando.", channel: "auto", sound: "autoOff",
  }),

  /** The local reader is the whole point; without it the loop sees nothing. */
  autoFailed: (): Toast => ({
    kind: "error", icon: "×", title: "Não consegui ligar o modo automático",
    detail: "O leitor de texto local não iniciou.",
    hint: "Use os atalhos por enquanto.", channel: "auto", ttl: 11000,
  }),

  /**
   * The hint names Alt+B rather than a video option.
   *
   * It used to say to switch to "Janela sem bordas" in the game's video
   * settings — advice the PES player cannot follow, because that game offers
   * only fullscreen and windowed. Pointing at a setting that does not exist is
   * worse than saying nothing: it reads as the app blaming the user.
   */
  fullscreenBlocked: (): Toast => ({
    kind: "warn", icon: "▣", title: "O app não aparece por cima",
    detail: "Em tela cheia exclusiva nada pode ser desenhado sobre o jogo.",
    hint: "Ponha o jogo em 'Janela' e aperte Alt+B para ele virar tela cheia sem bordas.",
    channel: "overlay", ttl: 13000,
  }),

  /**
   * Says the size, because the one way this goes wrong without failing is a
   * game whose resolution is smaller than the monitor: the window then fills
   * the screen with a stretched picture, and the number is the clue.
   */
  borderlessDone: (width: number, height: number): Toast => ({
    kind: "ok", icon: "▢", title: "Jogo sem bordas",
    detail: `A janela agora ocupa ${width}×${height}.`,
    hint: "O overlay e os avisos já aparecem por cima.", channel: "borderless", ttl: 9000,
  }),

  borderlessNoWindow: (): Toast => ({
    kind: "warn", icon: "▢", title: "Nenhuma janela escolhida",
    detail: "Escolha a janela do jogo nas configurações.",
    hint: "Bandeja → Configurações → Janela do jogo.", channel: "borderless", ttl: 11000,
  }),

  borderlessNotFound: (title: string): Toast => ({
    kind: "warn", icon: "▢", title: "Não encontrei a janela do jogo",
    detail: `Nada aberto agora se chama "${title}".`,
    hint: "Se o jogo está em tela cheia, mude para 'Janela' primeiro.",
    channel: "borderless", ttl: 11000,
  }),

  borderlessFailed: (): Toast => ({
    kind: "error", icon: "×", title: "Não consegui tirar as bordas",
    detail: "O Windows recusou a mudança na janela.",
    hint: "O diagnóstico na bandeja tem o motivo.", channel: "borderless", ttl: 11000,
  }),
};
