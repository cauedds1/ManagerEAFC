import { useState, useEffect, useRef, useCallback } from "react";
import {
  getSeasonRivals,
  setSeasonRivals,
  areRivalsLocked,
  lockRivals,
  MAX_RIVALS,
} from "@/lib/rivalsStorage";
import { getCachedClubList, searchClubs } from "@/lib/clubListCache";
import { ClubEntry } from "@/types/club";
import { useLang } from "@/hooks/useLang";
import { SETTINGS } from "@/lib/i18n";
import { isMissionComplete, completeMission } from "@/lib/missionStorage";

interface RivaisViewProps {
  seasonId: string;
  careerId?: string;
  isReadOnly?: boolean;
}

function ClubLogo({ logo, name }: { logo: string; name: string }) {
  const [err, setErr] = useState(false);
  return (
    <div
      className="flex-shrink-0 rounded-lg overflow-hidden flex items-center justify-center"
      style={{ width: 28, height: 28, background: "rgba(255,255,255,0.06)" }}
    >
      {logo && !err ? (
        <img
          src={logo}
          alt={name}
          onError={() => setErr(true)}
          style={{ width: 20, height: 20, objectFit: "contain" }}
        />
      ) : (
        <span className="text-white/40 font-black text-[9px]">
          {name.slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}

const MAX_SUGGESTIONS = 8;

export function RivaisView({ seasonId, careerId, isReadOnly }: RivaisViewProps) {
  const [lang] = useLang();
  const t = SETTINGS[lang];

  const [rivals, setRivals] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [clubs] = useState<ClubEntry[]>(() => getCachedClubList() ?? []);
  const [suggestions, setSuggestions] = useState<ClubEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const existing = getSeasonRivals(seasonId);
    setRivals(existing);
    setLocked(areRivalsLocked(seasonId));
    // Reconcile on open: rivals can already exist because the career wizard
    // pre-filled them, or because the save happened before the earlier
    // missions were done. Either way the objective IS met.
    if (careerId && existing.length > 0 && !isMissionComplete(careerId, "free_set_rivals")) {
      completeMission(careerId, "free_set_rivals");
    }
  }, [seasonId, careerId]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIdx(-1);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const addRival = useCallback(async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;

    let resolvedName = trimmed;

    if (clubs.length > 0) {
      const match = clubs.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
      if (!match) {
        setError(t.selectFromList);
        return;
      }
      resolvedName = match.name;
    }

    if (rivals.length >= MAX_RIVALS) {
      setError(t.maxRivalsError.replace("{max}", String(MAX_RIVALS)));
      return;
    }
    if (rivals.some((r) => r.toLowerCase() === resolvedName.toLowerCase())) {
      setError(t.rivalAlreadyAdded);
      return;
    }
    const next = [...rivals, resolvedName];
    setSaving(true);
    const saved = await setSeasonRivals(seasonId, next);
    setSaving(false);
    if (saved) {
      setRivals(next);
      setInput("");
      setError("");
      setSuggestions([]);
      setIsOpen(false);
      setActiveIdx(-1);
      // Credit on ANY successful save, not just the first rival of the season:
      // the old `rivals.length === 0` check gave the user exactly one shot.
      if (careerId && !isMissionComplete(careerId, "free_set_rivals")) {
        completeMission(careerId, "free_set_rivals");
      }
    } else {
      setError(t.rivalsLockedError);
    }
  }, [rivals, seasonId, clubs, t, careerId]);

  const handleInputChange = (value: string) => {
    setInput(value);
    setError("");
    setActiveIdx(-1);
    if (!value.trim() || clubs.length === 0) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }
    const filtered = searchClubs(value, clubs).slice(0, MAX_SUGGESTIONS);
    setSuggestions(filtered);
    setIsOpen(true);
  };

  const handleSelectSuggestion = (club: ClubEntry) => {
    setIsOpen(false);
    setActiveIdx(-1);
    void addRival(club.name);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setActiveIdx(-1);
      }
      return;
    }
    if (!isOpen || suggestions.length === 0) {
      if (e.key === "Enter") void addRival(input);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIdx >= 0 && suggestions[activeIdx]) {
        handleSelectSuggestion(suggestions[activeIdx]);
      } else {
        void addRival(input);
      }
    }
  };

  const handleRemove = async (name: string) => {
    if (locked) return;
    const next = rivals.filter((r) => r !== name);
    setSaving(true);
    const saved = await setSeasonRivals(seasonId, next);
    setSaving(false);
    if (saved) setRivals(next);
  };

  const handleLock = async () => {
    if (rivals.length === 0) {
      setError(t.addBeforeLock);
      return;
    }
    setSaving(true);
    await lockRivals(seasonId);
    setSaving(false);
    setLocked(true);
    setError("");
  };

  const canEdit = !locked && !isReadOnly;
  const isDisabled = rivals.length >= MAX_RIVALS || saving;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white/90">{t.rivaisTitle}</h3>
          <p className="text-xs text-white/40 mt-0.5">
            {locked
              ? t.rivaisLockedDesc
              : t.rivaisUnlockedDesc.replace("{max}", String(MAX_RIVALS))}
          </p>
        </div>
        {locked && (
          <span className="flex items-center gap-1 text-xs font-semibold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-1 rounded-lg shrink-0">
            {t.lockedBadge}
          </span>
        )}
      </div>

      {rivals.length === 0 && locked && (
        <p className="text-xs text-white/30 italic">{t.noRivals}</p>
      )}

      {rivals.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {rivals.map((r) => (
            <div
              key={r}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold"
              style={{
                background: "rgba(var(--club-primary-rgb),0.15)",
                border: "1px solid rgba(var(--club-primary-rgb),0.35)",
                color: "var(--club-primary)",
              }}
            >
              ⚔️ {r}
              {canEdit && (
                <button
                  onClick={() => void handleRemove(r)}
                  disabled={saving}
                  className="ml-1 text-white/30 hover:text-red-400 transition-colors text-xs leading-none disabled:opacity-40"
                  title={t.removeRivalTitle}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="space-y-3">
          <div ref={wrapperRef} className="relative">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => handleInputChange(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => {
                  if (suggestions.length > 0) setIsOpen(true);
                }}
                placeholder={clubs.length > 0 ? t.searchPlaceholderSystem : t.searchPlaceholderFree}
                disabled={isDisabled}
                className="flex-1 rounded-xl px-3 py-2 text-sm bg-white/5 border border-white/10 text-white placeholder-white/25 focus:outline-none focus:border-white/25 disabled:opacity-40"
              />
              <button
                onClick={() => void addRival(input)}
                disabled={!input.trim() || isDisabled}
                className="px-4 py-2 rounded-xl text-sm font-semibold transition-all disabled:opacity-40"
                style={{
                  background: "rgba(var(--club-primary-rgb),0.2)",
                  border: "1px solid rgba(var(--club-primary-rgb),0.4)",
                  color: "var(--club-primary)",
                }}
              >
                {saving ? "..." : t.addBtn}
              </button>
            </div>

            {isOpen && input.trim().length > 0 && clubs.length > 0 && (
              <div
                className="absolute left-0 right-0 z-50 mt-1 rounded-xl overflow-hidden"
                style={{
                  background: "var(--app-bg-lighter, #1a1a1a)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.6)",
                }}
              >
                {suggestions.length > 0 ? (
                  suggestions.map((club, idx) => {
                    const isActive = idx === activeIdx;
                    return (
                      <button
                        key={club.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectSuggestion(club);
                        }}
                        onMouseEnter={() => setActiveIdx(idx)}
                        className="w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors duration-100"
                        style={{
                          background: isActive
                            ? "rgba(var(--club-primary-rgb),0.12)"
                            : "transparent",
                          borderBottom: idx < suggestions.length - 1
                            ? "1px solid rgba(255,255,255,0.05)"
                            : "none",
                        }}
                      >
                        <ClubLogo logo={club.logo} name={club.name} />
                        <div className="flex-1 min-w-0">
                          <p
                            className="text-sm font-semibold truncate leading-tight"
                            style={{ color: isActive ? "var(--club-primary)" : "rgba(255,255,255,0.85)" }}
                          >
                            {club.name}
                          </p>
                          <p className="text-xs text-white/35 truncate leading-tight mt-0.5">
                            {club.league}
                          </p>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="px-4 py-3 text-xs text-white/35">
                    {t.noTeamFound.replace("{query}", input)}
                  </div>
                )}
              </div>
            )}
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          {rivals.length > 0 && (
            <button
              onClick={() => void handleLock()}
              disabled={saving}
              className="w-full py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-40"
              style={{
                background: "rgba(var(--club-primary-rgb),0.18)",
                border: "1px solid rgba(var(--club-primary-rgb),0.4)",
                color: "var(--club-primary)",
              }}
            >
              {t.lockBtn}
            </button>
          )}
        </div>
      )}

      <div className="rounded-xl p-3 space-y-1.5" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
        <p className="text-xs font-semibold text-white/50">{t.rivaisHowTitle}</p>
        <ul className="text-xs text-white/35 space-y-1 list-disc list-inside">
          <li>{t.rivaisHowBullet1}</li>
          <li>{t.rivaisHowBullet2}</li>
          <li>{t.rivaisHowBullet3}</li>
          <li>{t.rivaisHowBullet4}</li>
          <li>{t.rivaisHowBullet5}</li>
        </ul>
      </div>
    </div>
  );
}
