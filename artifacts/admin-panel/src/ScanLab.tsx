import { useState, useRef } from "react";

/**
 * Scan lab — a bench for the screenshot readers.
 *
 * Every reader in the product was built against descriptions of a screen and
 * verified by feeding its parser the numbers a real screenshot contains. That
 * proves the parsing, and proves nothing at all about what the vision model
 * actually returns when it looks at the image. This closes that gap: drop a
 * screenshot, see the raw answer.
 *
 * It shows the untouched response on purpose. A tidied view would hide exactly
 * what matters when a reader misbehaves — a key that never arrived, a number
 * that came back as a string, a name silently truncated.
 */

type Endpoint = {
  id: string;
  path: string;
  label: string;
  hint: string;
  /** Extra fields this endpoint reads, so the form only asks for what it uses. */
  wants: ("myClubName" | "squadNames" | "tabs")[];
};

const ENDPOINTS: Endpoint[] = [
  {
    id: "kickoff", path: "/api/scan-kickoff", label: "Escalação (team sheet)",
    hint: "Tela antes do apito — escudos, competição e os 11 de cada lado",
    wants: ["myClubName", "squadNames"],
  },
  {
    id: "gameplan", path: "/api/scan-game-plan", label: "Plano de jogo",
    hint: "Os dois times lado a lado, com campinho, formação e overalls",
    wants: ["myClubName", "squadNames"],
  },
  {
    id: "pes", path: "/api/scan-pes-performance", label: "Desempenho (PES)",
    hint: "Registro individual de jogo — lista de notas + stats do selecionado",
    wants: ["squadNames"],
  },
  {
    id: "table", path: "/api/scan-league-table", label: "Tabela de classificação",
    hint: "Classificação, com o ícone de controle marcando o seu time",
    wants: ["myClubName"],
  },
  {
    id: "events", path: "/api/scan-match-events", label: "Eventos da partida",
    hint: "Linha do tempo — gols, assistências e substituições com minuto",
    wants: ["squadNames"],
  },
  {
    id: "matchstats", path: "/api/scan-match-stats", label: "Fim de jogo (EA FC)",
    hint: "Estatísticas finais — placar, posse, chutes, passes",
    wants: [],
  },
];

const G = "#00e676";

export function ScanLab() {
  const [endpoint, setEndpoint] = useState<Endpoint>(ENDPOINTS[0]);
  const [image, setImage] = useState<{ dataUrl: string; mime: string; bytes: number } | null>(null);
  const [myClubName, setMyClubName] = useState("");
  const [squadNames, setSquadNames] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: number; ms: number; body: string } | null>(null);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const loadFile = (file: File) => {
    if (!file.type.startsWith("image/")) { setError("Isso não é uma imagem."); return; }
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      setImage({ dataUrl, mime: file.type, bytes: file.size });
      setResult(null);
    };
    reader.readAsDataURL(file);
  };

  // Pasting is how a screenshot usually arrives — straight from the clipboard,
  // without ever becoming a file on disk.
  const onPaste = (e: React.ClipboardEvent) => {
    const item = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"));
    const file = item?.getAsFile();
    if (file) loadFile(file);
  };

  const run = async () => {
    if (!image) return;
    setBusy(true);
    setError("");
    setResult(null);

    // The endpoints take raw base64, not a data URL.
    const base64 = image.dataUrl.split(",")[1] ?? "";
    const body: Record<string, unknown> = { image: base64, mimeType: image.mime };
    if (endpoint.wants.includes("myClubName") && myClubName.trim()) {
      body.myClubName = myClubName.trim();
    }
    if (endpoint.wants.includes("squadNames")) {
      const names = squadNames.split("\n").map((n) => n.trim()).filter(Boolean);
      if (names.length) body.squadNames = names;
    }

    const started = performance.now();
    try {
      const res = await fetch(endpoint.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let pretty = text;
      try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch { /* show it raw */ }
      setResult({ status: res.status, ms: Math.round(performance.now() - started), body: pretty });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const kb = image ? Math.round(image.bytes / 1024) : 0;

  return (
    <div className="space-y-4" onPaste={onPaste}>
      <div>
        <h2 className="text-white font-bold text-lg">Scan Lab</h2>
        <p className="text-white/40 text-sm mt-1">
          Solte uma captura do jogo e veja exatamente o que o leitor devolve. Cada teste gasta uma
          chamada de visão de verdade.
        </p>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" }}>
        {/* ── Entrada ── */}
        <div className="space-y-3">
          <div>
            <label className="text-white/45 text-xs block mb-1.5">Leitor</label>
            <select
              value={endpoint.id}
              onChange={(e) => {
                setEndpoint(ENDPOINTS.find((x) => x.id === e.target.value) ?? ENDPOINTS[0]);
                setResult(null);
              }}
              className="w-full px-3 py-2 rounded-lg text-white text-sm outline-none"
              style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" }}
            >
              {ENDPOINTS.map((e) => (
                <option key={e.id} value={e.id} style={{ background: "#0c0c14" }}>{e.label}</option>
              ))}
            </select>
            <p className="text-white/30 text-xs mt-1.5">{endpoint.hint}</p>
            <code className="text-white/25 text-[11px]">POST {endpoint.path}</code>
          </div>

          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadFile(f); }}
            className="rounded-xl flex items-center justify-center cursor-pointer overflow-hidden"
            style={{
              minHeight: 180, background: "rgba(255,255,255,0.02)",
              border: `1px dashed ${image ? "rgba(0,230,118,0.4)" : "rgba(255,255,255,0.15)"}`,
            }}
          >
            {image
              ? <img src={image.dataUrl} alt="" style={{ maxWidth: "100%", maxHeight: 260, objectFit: "contain" }} />
              : <span className="text-white/30 text-sm px-4 text-center">
                  Clique, arraste ou cole (Ctrl+V) uma captura
                </span>}
          </div>
          <input
            ref={fileRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); }}
          />
          {image && <p className="text-white/30 text-xs">{kb} KB · {image.mime}</p>}

          {endpoint.wants.includes("myClubName") && (
            <div>
              <label className="text-white/45 text-xs block mb-1.5">
                Seu clube <span className="text-white/25">— decide qual lado é o seu</span>
              </label>
              <input
                value={myClubName} onChange={(e) => setMyClubName(e.target.value)}
                placeholder="Figueirense" spellCheck={false}
                className="w-full px-3 py-2 rounded-lg text-white text-sm outline-none"
                style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.1)" }}
              />
            </div>
          )}

          {endpoint.wants.includes("squadNames") && (
            <div>
              <label className="text-white/45 text-xs block mb-1.5">
                Elenco <span className="text-white/25">— um nome por linha, resolve nomes cortados</span>
              </label>
              <textarea
                value={squadNames} onChange={(e) => setSquadNames(e.target.value)}
                rows={6} spellCheck={false}
                placeholder={"Fabrício Santana\nAnderson Conceição\nJhonnathan"}
                className="w-full px-3 py-2 rounded-lg text-white text-sm outline-none font-mono"
                style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.1)" }}
              />
            </div>
          )}

          <button
            onClick={() => void run()} disabled={!image || busy}
            className="px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-40"
            style={{ background: G, color: "#042" }}
          >
            {busy ? "Lendo…" : "Testar"}
          </button>
          {error && <p className="text-xs" style={{ color: "#f87171" }}>{error}</p>}
        </div>

        {/* ── Resposta ── */}
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-3">
            <label className="text-white/45 text-xs">Resposta</label>
            {result && (
              <>
                <span
                  className="text-[11px] font-bold px-2 py-0.5 rounded"
                  style={{
                    background: result.status < 300 ? "rgba(0,230,118,0.12)" : "rgba(248,113,113,0.12)",
                    color: result.status < 300 ? G : "#f87171",
                  }}
                >
                  {result.status}
                </span>
                <span className="text-white/30 text-[11px]">{result.ms} ms</span>
              </>
            )}
          </div>
          <pre
            className="rounded-xl p-3 text-[11.5px] leading-relaxed overflow-auto font-mono"
            style={{
              background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.08)",
              color: "rgba(255,255,255,0.75)", minHeight: 420, maxHeight: 620, whiteSpace: "pre-wrap",
            }}
          >
            {result?.body ?? (busy ? "…" : "A resposta crua aparece aqui.")}
          </pre>
        </div>
      </div>
    </div>
  );
}
