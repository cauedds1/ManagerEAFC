import { useState, useEffect, useRef, useMemo } from "react";
import { proxyImageUrl } from "@/lib/proxyImage";
import { getCachedClubList } from "@/lib/clubListCache";
import { searchStaticClubs } from "@/lib/staticClubList";
import { searchNationalTeams, crestUrl, nationalTeamName } from "@/lib/nationalTeams";

// Presentational building blocks recycled from the manager match modal
// (RegistrarPartidaModal). Kept here so Player Mode reuses the exact same look
// without importing from — or modifying — the manager modal file.

export function ClubBadge({ src, name, size = 28 }: { src: string | null; name: string; size?: number }) {
  const [err, setErr] = useState(false);
  const proxied = proxyImageUrl(src);
  if (!proxied || err) {
    return (
      <div
        className="rounded-lg flex items-center justify-center font-black text-white/40 flex-shrink-0"
        style={{ width: size, height: size, background: "rgba(255,255,255,0.06)", fontSize: size / 3 }}
      >
        {name.slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return <img src={proxied} alt={name} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} onError={() => setErr(true)} />;
}

export function ScoreInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [raw, setRaw] = useState(value === 0 ? "0" : String(value));
  useEffect(() => {
    const n = parseInt(raw, 10);
    if (!isNaN(n) && n !== value) setRaw(value === 0 ? "0" : String(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      type="text"
      inputMode="numeric"
      value={raw}
      onChange={(e) => {
        const s = e.target.value.replace(/[^\d]/g, "").slice(0, 2);
        const num = s === "" ? 0 : Math.min(99, parseInt(s, 10));
        setRaw(s === "" ? "0" : String(num));
        onChange(num);
      }}
      onFocus={(e) => { if (raw === "0") e.target.select(); }}
      onBlur={() => { if (raw === "") setRaw("0"); }}
      className="rounded-xl text-white font-black text-center focus:outline-none glass tabular-nums"
      style={{ width: 60, height: 56, fontSize: 28, border: "1px solid rgba(255,255,255,0.1)", caretColor: "#00e676" }}
    />
  );
}

export function OpponentAutocomplete({
  value,
  onChange,
  onSelectClub,
  placeholder,
  nationalMode,
}: {
  value: string;
  onChange: (v: string) => void;
  onSelectClub: (logo: string | null) => void;
  placeholder?: string;
  /** National-team matches: suggest SELECTIONS (with crests) before clubs. */
  nationalMode?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    if (!value.trim() || !open) return [];
    const national: Array<{ id: number | string; name: string; logo: string; league: string }> = nationalMode
      ? searchNationalTeams(value, 6).map((n) => ({ id: `nt-${n.code}`, name: nationalTeamName(n, "pt"), logo: crestUrl(n.code), league: "Seleção" }))
      : [];
    const cached = getCachedClubList();
    const q = value.toLowerCase().trim();
    const clubs = cached && cached.length > 0
      ? cached.filter((c) => c.name.toLowerCase().includes(q) || c.league.toLowerCase().includes(q)).slice(0, nationalMode ? 4 : 8)
      : searchStaticClubs(value);
    return [...national, ...clubs].slice(0, 8);
  }, [value, open, nationalMode]);

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass"
        style={{ border: "1px solid rgba(255,255,255,0.08)" }}
      />
      {open && suggestions.length > 0 && (
        <div
          className="absolute z-30 left-0 right-0 mt-1 rounded-2xl overflow-hidden shadow-2xl"
          style={{ background: "rgba(15,15,20,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}
        >
          {suggestions.map((club) => (
            <button
              key={club.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(club.name);
                onSelectClub(club.logo || null);
                setOpen(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/10 transition-colors text-left"
            >
              <ClubBadge src={club.logo} name={club.name} size={24} />
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-semibold truncate">{club.name}</p>
                <p className="text-white/35 text-xs truncate">{club.league}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
