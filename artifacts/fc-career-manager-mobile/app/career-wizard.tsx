import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch, proxyImageUrl } from "@/lib/api";
import { useCareer } from "@/contexts/CareerContext";
import { useLang } from "@/hooks/useLang";
import { CAREER } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorBlock } from "@/components/ui/ErrorBlock";

const CLUBS_CACHE_KEY = "fc_clubs_cache_v2";

interface Club {
  id: number;
  name: string;
  logo?: string;
  leagueLogo?: string;
  league: string;
  leagueId?: number;
  country?: string;
}

interface LeagueGroup {
  league: string;
  country: string;
  leagueId: number;
  leagueLogo: string;
  clubs: Club[];
}

/** Resolves the best loadable URI for an image.
 *  - R2 / CDN URLs: use directly (no proxy needed).
 *  - api-sports.io URLs: route through server proxy (hotlink protection).
 *  - Empty/null: returns "". */
function resolveImageUri(url: string | null | undefined): string {
  if (!url) return "";
  if (url.includes("media.api-sports.io") || url.includes("v3.football.api-sports.io")) {
    return proxyImageUrl(url);
  }
  return url;
}

/** Image that shows a dark placeholder while loading and an emoji if the URL fails. */
function SmartImage({
  uri,
  size,
  fallback = "⚽",
  style,
}: {
  uri?: string | null;
  size: number;
  fallback?: string;
  style?: object;
}) {
  const [err, setErr] = useState(false);
  const resolved = resolveImageUri(uri);
  if (!resolved || err) {
    return (
      <View style={[{ width: size, height: size, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" }, style]}>
        <Text style={{ fontSize: size * 0.44 }}>{fallback}</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: resolved }}
      style={[{ width: size, height: size, backgroundColor: Colors.surface }, style]}
      resizeMode="contain"
      onError={() => setErr(true)}
    />
  );
}

type ListItem =
  | { type: "custom"; key: string }
  | { type: "league"; key: string; group: LeagueGroup }
  | { type: "club"; key: string; club: Club };

interface SquadPlayer {
  id: number;
  name: string;
  age: number;
  position: string;
  positionPtBr: string;
  photo?: string;
  number?: number;
}

interface SquadResponse {
  players: SquadPlayer[];
  cachedAt: number;
}

type PosGroup = "GOL" | "DEF" | "MID" | "ATA";

const TOTAL_STEPS = 4;
const POS_ORDER: PosGroup[] = ["GOL", "DEF", "MID", "ATA"];

export default function CareerWizardScreen() {
  const [lang] = useLang();
  const t = CAREER[lang];
  const { createCareer, selectCareer } = useCareer();

  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Step 1 — Coach
  const [coachName, setCoachName] = useState("");
  const [coachNationality, setCoachNationality] = useState("");
  const [coachAge, setCoachAge] = useState("");
  const [coachPhotoUri, setCoachPhotoUri] = useState<string | null>(null);

  // Step 2 — Club
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubsLoading, setClubsLoading] = useState(false);
  const [clubSearch, setClubSearch] = useState("");
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);
  const [expandedLeague, setExpandedLeague] = useState<string | null>(null);
  const [customMode, setCustomMode] = useState(false);
  const [customClubName, setCustomClubName] = useState("");
  const [customLeague, setCustomLeague] = useState("");

  // Step 3 — Squad preview
  const [squad, setSquad] = useState<SquadPlayer[] | null>(null);
  const [squadLoading, setSquadLoading] = useState(false);

  // Step 4 — Setup
  const [season, setSeason] = useState("");
  const [project, setProject] = useState("");
  const [competitions, setCompetitions] = useState<string[]>([]);
  const [competitionInput, setCompetitionInput] = useState("");

  // Load clubs on step 2 — serve from AsyncStorage cache first, fetch only if missing
  useEffect(() => {
    if (step !== 2 || clubs.length > 0) return;
    setClubsLoading(true);
    AsyncStorage.getItem(CLUBS_CACHE_KEY)
      .then((raw) => {
        if (raw) {
          const cached = JSON.parse(raw) as Club[];
          if (Array.isArray(cached) && cached.length > 0) {
            setClubs(cached);
            setClubsLoading(false);
            return;
          }
        }
        // No local cache — fetch from server and persist permanently
        return apiFetch<{ clubs: Club[] }>("/clubs").then((res) => {
          const list = res.clubs ?? [];
          setClubs(list);
          if (list.length > 0) {
            AsyncStorage.setItem(CLUBS_CACHE_KEY, JSON.stringify(list)).catch(() => {});
          }
        });
      })
      .catch(() => {})
      .finally(() => setClubsLoading(false));
  }, [step]);

  // Load squad on step 3
  useEffect(() => {
    if (step !== 3) return;
    const clubId = selectedClub?.id;
    if (!clubId || clubId <= 0 || customMode) { setSquad(null); return; }
    setSquadLoading(true);
    setSquad(null);
    apiFetch<SquadResponse>(`/squad/${clubId}`)
      .then((res) => setSquad(res.players ?? []))
      .catch(() => setSquad([]))
      .finally(() => setSquadLoading(false));
  }, [step]);

  // Auto-expand the selected club's league when returning to step 2
  useEffect(() => {
    if (step === 2 && selectedClub && !clubSearch.trim()) {
      setExpandedLeague(selectedClub.league);
    }
  }, [step]);

  // ── Derived: league groups ────────────────────────────────────────────────
  const leagueGroups = useMemo<LeagueGroup[]>(() => {
    const map = new Map<string, LeagueGroup>();
    for (const c of clubs) {
      if (!map.has(c.league)) {
        map.set(c.league, {
          league: c.league,
          country: c.country ?? "",
          leagueId: c.leagueId ?? 0,
          leagueLogo: c.leagueLogo ?? "",
          clubs: [],
        });
      }
      map.get(c.league)!.clubs.push(c);
    }
    return Array.from(map.values()).sort((a, b) => a.league.localeCompare(b.league));
  }, [clubs]);

  // Search: null = show accordion; array = flat results
  const searchResults = useMemo<Club[] | null>(() => {
    const q = clubSearch.toLowerCase().trim();
    if (q.length < 2) return null;
    const seen = new Set<number>();
    const out: Club[] = [];
    for (const c of clubs) {
      if (!seen.has(c.id) && (c.name.toLowerCase().includes(q) || c.league.toLowerCase().includes(q))) {
        seen.add(c.id);
        out.push(c);
      }
    }
    return out.slice(0, 60);
  }, [clubs, clubSearch]);

  // Flat items for accordion (only used when searchResults is null)
  const accordionItems = useMemo<ListItem[]>(() => {
    const items: ListItem[] = [{ type: "custom", key: "__custom" }];
    for (const g of leagueGroups) {
      items.push({ type: "league", key: `l|${g.league}`, group: g });
      if (expandedLeague === g.league) {
        for (const c of g.clubs) {
          items.push({ type: "club", key: `c|${c.id}`, club: c });
        }
      }
    }
    return items;
  }, [leagueGroups, expandedLeague]);

  const squadByPos = useMemo(() => {
    if (!squad) return null;
    const groups: Record<PosGroup, SquadPlayer[]> = { GOL: [], DEF: [], MID: [], ATA: [] };
    for (const p of squad) {
      const pos = (p.positionPtBr ?? "MID") as PosGroup;
      groups[pos in groups ? pos : "MID"].push(p);
    }
    return groups;
  }, [squad]);

  const avgAge = useMemo(() => {
    if (!squad || squad.length === 0) return null;
    const sum = squad.reduce((acc, p) => acc + (p.age ?? 0), 0);
    return (sum / squad.length).toFixed(1);
  }, [squad]);

  const posLabel = (pos: PosGroup) =>
    ({ GOL: t.posGOL, DEF: t.posDEF, MID: t.posMID, ATA: t.posATA }[pos]);

  const competitionSuggestions = useMemo(() => {
    const common: Record<string, string[]> = {
      pt: ["Copa Nacional", "Champions League", "Europa League", "Conference League"],
      en: ["National Cup", "Champions League", "Europa League", "Conference League"],
      de: ["DFB-Pokal", "Champions League", "Europa League", "Conference League"],
      es: ["Copa Nacional", "Champions League", "Europa League", "Conference League"],
    };
    const base = common[lang] ?? common.en;
    if (selectedClub?.league) return [selectedClub.league, ...base];
    return base;
  }, [selectedClub, lang]);

  function addCompetition(name: string) {
    const trimmed = name.trim();
    if (!trimmed || competitions.includes(trimmed)) return;
    setCompetitions((prev) => [...prev, trimmed]);
  }

  function removeCompetition(name: string) {
    setCompetitions((prev) => prev.filter((c) => c !== name));
  }

  function addCompetitionFromInput() {
    if (!competitionInput.trim()) return;
    addCompetition(competitionInput);
    setCompetitionInput("");
  }

  // ── Photo picker ─────────────────────────────────────────────────────────
  async function pickCoachPhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      base64: true,
    });
    if (!result.canceled && result.assets[0]?.base64) {
      setCoachPhotoUri(`data:image/jpeg;base64,${result.assets[0].base64}`);
    }
  }

  // ── Navigation ────────────────────────────────────────────────────────────
  function goNext() {
    setError("");
    if (step === 1) {
      if (!coachName.trim()) { setError(t.errCoachName); return; }
      setStep(2);
    } else if (step === 2) {
      if (!customMode && !selectedClub) { setError(t.errClubName); return; }
      if (customMode && !customClubName.trim()) { setError(t.errClubName); return; }
      setStep(3);
    } else if (step === 3) {
      setStep(4);
    }
  }

  function goBack() {
    setError("");
    setStep((s) => s - 1);
  }

  async function handleCreate(skipConfig = false) {
    setError("");
    setSaving(true);
    try {
      const club = customMode
        ? { id: 0, name: customClubName.trim(), league: customLeague.trim(), logo: undefined, country: undefined }
        : selectedClub!;

      const id = await createCareer({
        coach: {
          name: coachName.trim(),
          nationality: coachNationality.trim() || undefined,
          age: coachAge ? parseInt(coachAge, 10) : undefined,
          photo: coachPhotoUri ?? undefined,
        },
        clubId: club.id,
        clubName: club.name,
        clubLogo: (club as Club).logo,
        clubLeague: club.league || undefined,
        clubCountry: club.country || undefined,
        season: skipConfig ? undefined : (season.trim() || undefined),
        projeto: skipConfig ? undefined : (project.trim() || undefined),
        competitions: skipConfig ? undefined : (competitions.length > 0 ? competitions : undefined),
      });

      const freshCareers = await apiFetch<{ id: string }[]>("/careers", { auth: true });
      const created = (freshCareers as any[]).find((c: any) => c.id === id);
      if (created) await selectCareer(created);

      router.replace("/(tabs)");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.errCoachName);
    } finally {
      setSaving(false);
    }
  }

  const currentClubName = customMode ? customClubName : selectedClub?.name ?? "";
  const currentClubLogo = (!customMode && selectedClub?.logo) ? selectedClub.logo : undefined;

  // ── Club row renderer (shared between accordion and search) ───────────────
  const renderClubRow = useCallback((c: Club, indented = false) => (
    <Pressable
      key={c.id}
      style={[styles.clubRow, indented && styles.clubRowIndented, selectedClub?.id === c.id && styles.clubRowSelected]}
      onPress={() => { setSelectedClub(c); setError(""); }}
    >
      <SmartImage uri={c.logo} size={36} fallback="⚽" style={{ borderRadius: 4 }} />
      <View style={styles.clubInfo}>
        <Text style={styles.clubRowName} numberOfLines={1}>{c.name}</Text>
        {!indented && (
          <Text style={styles.clubRowLeague} numberOfLines={1}>{c.league}{c.country ? ` · ${c.country}` : ""}</Text>
        )}
      </View>
      {selectedClub?.id === c.id && <Text style={styles.checkmark}>✓</Text>}
    </Pressable>
  ), [selectedClub]);

  const renderAccordionItem = useCallback(({ item }: { item: ListItem }) => {
    if (item.type === "custom") {
      return (
        <Pressable style={styles.customClubRow} onPress={() => { setCustomMode(true); setSelectedClub(null); setError(""); }}>
          <Text style={styles.customClubText}>{t.customClub}</Text>
        </Pressable>
      );
    }
    if (item.type === "league") {
      const g = item.group;
      const isExpanded = expandedLeague === g.league;
      const hasSelected = selectedClub && g.clubs.some((c) => c.id === selectedClub.id);
      // Use R2-cached logo from DB; fall back to api-sports.io URL (proxied by SmartImage)
      const leagueLogoUri = g.leagueLogo ||
        (g.leagueId > 0 ? `https://media.api-sports.io/football/leagues/${g.leagueId}.png` : null);
      return (
        <Pressable
          style={[styles.leagueRow, (isExpanded || hasSelected) && styles.leagueRowActive]}
          onPress={() => setExpandedLeague(isExpanded ? null : g.league)}
        >
          <SmartImage uri={leagueLogoUri} size={32} fallback="🏆" style={{ borderRadius: 4, marginRight: 10 }} />
          <View style={styles.leagueInfo}>
            <Text style={[styles.leagueName, hasSelected && styles.leagueNameSelected]} numberOfLines={1}>
              {g.league}
            </Text>
            <Text style={styles.leagueMeta} numberOfLines={1}>
              {g.country ? `${g.country} · ` : ""}{g.clubs.length} {t.clubsLabel}
              {hasSelected ? `  ✓ ${selectedClub!.name}` : ""}
            </Text>
          </View>
          <Text style={[styles.leagueChevron, isExpanded && styles.leagueChevronUp]}>›</Text>
        </Pressable>
      );
    }
    return renderClubRow(item.club, true);
  }, [expandedLeague, selectedClub, t, renderClubRow]);

  const renderSearchItem = useCallback(({ item }: { item: Club }) => renderClubRow(item, false), [renderClubRow]);

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={step > 1 ? goBack : () => router.back()} hitSlop={8} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{t.newCareer}</Text>
        <View style={styles.steps}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <View key={i} style={[styles.dot, i + 1 === step && styles.dotActive, i + 1 < step && styles.dotDone]} />
          ))}
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        {/* ── Step 1: Coach ── */}
        {step === 1 && (
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.stepTitle}>{t.coachStep}</Text>

            {/* Photo picker */}
            <View style={styles.photoSection}>
              <Pressable style={styles.photoCircle} onPress={pickCoachPhoto}>
                {coachPhotoUri ? (
                  <Image source={{ uri: coachPhotoUri }} style={styles.photoImage} />
                ) : (
                  <View style={styles.photoPlaceholder}>
                    <Text style={styles.photoIcon}>👤</Text>
                  </View>
                )}
                <View style={styles.photoBadge}>
                  <Text style={styles.photoBadgeText}>+</Text>
                </View>
              </Pressable>
              <Pressable onPress={pickCoachPhoto}>
                <Text style={styles.photoLabel}>{coachPhotoUri ? t.changePhoto : t.addPhoto}</Text>
              </Pressable>
            </View>

            <View style={styles.form}>
              <Input label={t.coachName} value={coachName} onChangeText={setCoachName} placeholder="José Mourinho" autoCapitalize="words" returnKeyType="next" />
              <Input label={t.coachNationality} value={coachNationality} onChangeText={setCoachNationality} placeholder="Portugal" autoCapitalize="words" returnKeyType="next" />
              <Input label={t.coachAge} value={coachAge} onChangeText={setCoachAge} placeholder="55" keyboardType="number-pad" returnKeyType="done" onSubmitEditing={goNext} />
              {error ? <ErrorBlock message={error} /> : null}
              <Button label={t.next} onPress={goNext} />
            </View>
          </ScrollView>
        )}

        {/* ── Step 2: Club ── */}
        {step === 2 && (
          <View style={styles.flex}>
            <Text style={[styles.stepTitle, styles.stepTitlePad]}>{t.clubStep}</Text>

            {!customMode ? (
              <>
                <View style={styles.searchBox}>
                  <TextInput
                    style={styles.searchInput}
                    value={clubSearch}
                    onChangeText={setClubSearch}
                    placeholder={t.searchLeagueOrClub}
                    placeholderTextColor={Colors.textDim}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {clubSearch.length > 0 && (
                    <Pressable onPress={() => setClubSearch("")} hitSlop={8} style={styles.searchClear}>
                      <Text style={styles.searchClearText}>✕</Text>
                    </Pressable>
                  )}
                </View>

                {clubsLoading ? (
                  <View style={styles.center}><ActivityIndicator color={Colors.green} /></View>
                ) : searchResults !== null ? (
                  /* Flat search results */
                  <FlatList
                    data={searchResults}
                    keyExtractor={(c) => String(c.id)}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.clubList}
                    keyboardShouldPersistTaps="handled"
                    ListHeaderComponent={
                      <Pressable style={styles.customClubRow} onPress={() => { setCustomMode(true); setSelectedClub(null); setError(""); }}>
                        <Text style={styles.customClubText}>{t.customClub}</Text>
                      </Pressable>
                    }
                    ListEmptyComponent={
                      <Text style={styles.noResults}>—</Text>
                    }
                    renderItem={renderSearchItem}
                  />
                ) : (
                  /* League accordion */
                  <FlatList
                    data={accordionItems}
                    keyExtractor={(item) => item.key}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.clubList}
                    keyboardShouldPersistTaps="handled"
                    renderItem={renderAccordionItem}
                  />
                )}
              </>
            ) : (
              <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <View style={styles.form}>
                  <Input label={t.customClubName} value={customClubName} onChangeText={setCustomClubName} placeholder="FC Estrela" autoCapitalize="words" returnKeyType="next" />
                  <Input label={t.customLeague} value={customLeague} onChangeText={setCustomLeague} placeholder="Liga Nacional" autoCapitalize="words" returnKeyType="done" />
                  <Pressable onPress={() => { setCustomMode(false); setCustomClubName(""); setCustomLeague(""); }}>
                    <Text style={styles.backToListText}>← {t.clubStep}</Text>
                  </Pressable>
                </View>
              </ScrollView>
            )}

            {error ? <View style={styles.errorPad}><ErrorBlock message={error} /></View> : null}
            <View style={styles.stepFooter}><Button label={t.next} onPress={goNext} /></View>
          </View>
        )}

        {/* ── Step 3: Squad preview ── */}
        {step === 3 && (
          <View style={styles.flex}>
            <View style={styles.squadHeader}>
              <SmartImage uri={currentClubLogo} size={56} fallback="⚽" style={{ borderRadius: 6 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.squadClubName} numberOfLines={1}>{currentClubName}</Text>
                <Text style={styles.stepTitle2}>{t.squadPreviewStep}</Text>
              </View>
            </View>

            {squadLoading ? (
              <View style={styles.center}>
                <ActivityIndicator color={Colors.green} />
                <Text style={styles.loadingText}>{t.loadingSquad}</Text>
              </View>
            ) : !squad || squad.length === 0 ? (
              <View style={styles.center}>
                <Text style={styles.noSquadEmoji}>👤</Text>
                <Text style={styles.noSquadTitle}>{t.noSquadData}</Text>
                <Text style={styles.noSquadSub}>{t.noSquadDataSub}</Text>
              </View>
            ) : (
              <>
                <View style={styles.squadStats}>
                  <View style={styles.squadStat}>
                    <Text style={styles.squadStatNum}>{squad.length}</Text>
                    <Text style={styles.squadStatLabel}>{t.playerCount}</Text>
                  </View>
                  <View style={styles.squadStatDivider} />
                  <View style={styles.squadStat}>
                    <Text style={styles.squadStatNum}>{avgAge}</Text>
                    <Text style={styles.squadStatLabel}>{t.avgAge}</Text>
                  </View>
                  {squadByPos && POS_ORDER.map((pos) => (
                    squadByPos[pos].length > 0 ? (
                      <View key={pos} style={styles.squadStat}>
                        <Text style={styles.squadStatNum}>{squadByPos[pos].length}</Text>
                        <Text style={styles.squadStatLabel}>{pos}</Text>
                      </View>
                    ) : null
                  ))}
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.squadList}>
                  {squadByPos && POS_ORDER.map((pos) => {
                    const group = squadByPos[pos];
                    if (group.length === 0) return null;
                    return (
                      <View key={pos}>
                        <Text style={styles.posGroupLabel}>{posLabel(pos)}</Text>
                        {group.map((player) => (
                          <View key={player.id} style={styles.playerRow}>
                            <SmartImage uri={player.photo} size={36} fallback="👤" style={{ borderRadius: 18 }} />
                            <View style={styles.playerInfo}>
                              <Text style={styles.playerName} numberOfLines={1}>{player.name}</Text>
                              <Text style={styles.playerAge}>{player.age} anos</Text>
                            </View>
                            {player.number ? (
                              <View style={styles.playerNumber}>
                                <Text style={styles.playerNumberText}>{player.number}</Text>
                              </View>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    );
                  })}
                </ScrollView>
              </>
            )}

            <View style={styles.stepFooter}>
              <Button label={squad && squad.length > 0 ? t.next : t.continueWithout} onPress={goNext} />
            </View>
          </View>
        )}

        {/* ── Step 4: Setup ── */}
        {step === 4 && (
          <ScrollView contentContainerStyle={styles.setupScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Club summary */}
            <View style={styles.setupHeader}>
              <SmartImage uri={currentClubLogo} size={44} fallback="⚽" style={{ borderRadius: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.setupClubName} numberOfLines={1}>{currentClubName}</Text>
                <Text style={styles.setupClubLeague} numberOfLines={1}>{selectedClub?.league || customLeague || ""}</Text>
              </View>
            </View>

            <Text style={styles.stepTitle}>{t.setupStep}</Text>
            <Text style={styles.setupSubtitle}>{t.configSubtitle}</Text>

            {/* Season */}
            <Input label={t.season} value={season} onChangeText={setSeason} placeholder={t.seasonPlaceholder} returnKeyType="done" />

            {/* Career project section */}
            <View style={styles.setupCard}>
              <Text style={styles.sectionTitle}>{t.projectTitle}</Text>
              <Text style={styles.sectionDesc}>{t.projectDesc}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow} contentContainerStyle={styles.chipsRowContent}>
                {([t.proj1, t.proj2, t.proj3, t.proj4] as string[]).map((p) => (
                  <Pressable
                    key={p}
                    style={[styles.chip, project === p && styles.chipSelected]}
                    onPress={() => setProject((prev) => prev === p ? "" : p)}
                  >
                    <Text style={[styles.chipText, project === p && styles.chipTextSelected]} numberOfLines={2}>{p}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Input value={project} onChangeText={setProject} placeholder={t.projectPlaceholder} multiline numberOfLines={3} />
            </View>

            {/* Competitions section */}
            <View style={styles.setupCard}>
              <Text style={styles.sectionTitle}>{t.competitionsTitle}</Text>
              <Text style={styles.sectionDesc}>{t.competitionsDesc}</Text>

              {competitions.length > 0 ? (
                <View style={styles.compChipsWrap}>
                  {competitions.map((c) => (
                    <View key={c} style={styles.compChip}>
                      <Text style={styles.compChipText} numberOfLines={1}>{c}</Text>
                      <Pressable onPress={() => removeCompetition(c)} hitSlop={6}>
                        <Text style={styles.compChipX}>✕</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.noCompText}>{t.noCompetitions}</Text>
              )}

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow} contentContainerStyle={styles.chipsRowContent}>
                {competitionSuggestions.filter((s) => !competitions.includes(s)).map((s) => (
                  <Pressable key={s} style={styles.chip} onPress={() => addCompetition(s)}>
                    <Text style={styles.chipText} numberOfLines={1}>+ {s}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={styles.compInputRow}>
                <TextInput
                  style={styles.compTextInput}
                  value={competitionInput}
                  onChangeText={setCompetitionInput}
                  placeholder={t.competitionPlaceholder}
                  placeholderTextColor={Colors.textDim}
                  returnKeyType="done"
                  onSubmitEditing={addCompetitionFromInput}
                />
                <Pressable style={styles.compAddBtn} onPress={addCompetitionFromInput}>
                  <Text style={styles.compAddText}>+</Text>
                </Pressable>
              </View>
            </View>

            {error ? <ErrorBlock message={error} /> : null}

            <Button label={saving ? t.creating : t.createCareer} onPress={() => handleCreate()} loading={saving} disabled={saving} />
            <Button label={t.configLater} onPress={() => handleCreate(true)} variant="ghost" disabled={saving} />
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: { width: 32 },
  backText: { fontFamily: Font.bodyBold, fontSize: 20, color: Colors.green },
  headerTitle: { fontFamily: Font.bodyBold, fontSize: 16, color: Colors.text },
  steps: { flexDirection: "row", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.border },
  dotActive: { backgroundColor: Colors.green, width: 20, borderRadius: 4 },
  dotDone: { backgroundColor: Colors.greenDim, borderWidth: 1, borderColor: Colors.greenBorder },

  scroll: { flexGrow: 1, paddingHorizontal: Spacing.md, paddingVertical: Spacing.lg, gap: Spacing.lg },
  stepTitle: { fontFamily: Font.display, fontSize: 28, color: Colors.green, letterSpacing: 1 },
  stepTitle2: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.textMuted },
  stepTitlePad: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  form: { gap: Spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: Spacing.md, padding: Spacing.xl },
  loadingText: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted },

  // Coach photo
  photoSection: { alignItems: "center", gap: Spacing.sm },
  photoCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2,
    borderColor: Colors.greenBorder,
    borderStyle: "dashed",
    overflow: "hidden",
    position: "relative",
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  photoImage: { width: 88, height: 88, borderRadius: 44 },
  photoPlaceholder: { alignItems: "center", justifyContent: "center" },
  photoIcon: { fontSize: 36 },
  photoBadge: {
    position: "absolute",
    bottom: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.green,
    alignItems: "center",
    justifyContent: "center",
  },
  photoBadgeText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.bg, lineHeight: 22 },
  photoLabel: { fontFamily: Font.bodyMedium, fontSize: 13, color: Colors.green },

  // Search box
  searchBox: {
    margin: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  searchInput: { fontFamily: Font.body, fontSize: 15, color: Colors.text, flex: 1 },
  searchClear: { paddingLeft: Spacing.sm },
  searchClearText: { fontFamily: Font.body, fontSize: 13, color: Colors.textMuted },

  // Club / league list
  clubList: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xxl, gap: 6 },
  noResults: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, textAlign: "center", paddingTop: Spacing.xl },

  customClubRow: {
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    marginBottom: 6,
    alignItems: "center",
  },
  customClubText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.green },

  // League row
  leagueRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  leagueRowActive: { borderColor: Colors.greenBorder, backgroundColor: Colors.greenDim },
  leagueInfo: { flex: 1 },
  leagueName: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.text },
  leagueNameSelected: { color: Colors.green },
  leagueMeta: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  leagueChevron: {
    fontFamily: Font.bodyBold,
    fontSize: 22,
    color: Colors.textMuted,
    transform: [{ rotate: "0deg" }],
    width: 24,
    textAlign: "center",
  },
  leagueChevronUp: { transform: [{ rotate: "90deg" }] },

  // Club row
  clubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  clubRowIndented: {
    marginLeft: Spacing.md,
    backgroundColor: "rgba(255,255,255,0.02)",
  },
  clubRowSelected: { borderColor: Colors.greenBorder, backgroundColor: Colors.greenDim },
  clubRowLogo: { width: 36, height: 36, borderRadius: Radius.sm },
  clubInfo: { flex: 1 },
  clubRowName: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.text },
  clubRowLeague: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted },
  checkmark: { fontFamily: Font.bodyBold, fontSize: 16, color: Colors.green },
  backToListText: { fontFamily: Font.bodyMedium, fontSize: 13, color: Colors.green },
  errorPad: { paddingHorizontal: Spacing.md },
  stepFooter: { padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },

  // Squad preview
  squadHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  squadClubLogo: { width: 56, height: 56, borderRadius: Radius.md },
  squadClubName: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.text },
  squadStats: {
    flexDirection: "row",
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    flexWrap: "wrap",
  },
  squadStat: { alignItems: "center" },
  squadStatNum: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.green },
  squadStatLabel: { fontFamily: Font.body, fontSize: 10, color: Colors.textMuted },
  squadStatDivider: { width: 1, backgroundColor: Colors.border, alignSelf: "stretch" },
  squadList: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, paddingBottom: Spacing.xl, gap: 4 },
  posGroupLabel: {
    fontFamily: Font.bodyBold, fontSize: 11, color: Colors.green,
    letterSpacing: 1, textTransform: "uppercase", marginTop: Spacing.sm, marginBottom: 4,
  },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surface,
  },
  playerPhoto: { width: 36, height: 36, borderRadius: 18 },
  playerInfo: { flex: 1 },
  playerName: { fontFamily: Font.bodyMedium, fontSize: 14, color: Colors.text },
  playerAge: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted },
  playerNumber: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    alignItems: "center", justifyContent: "center",
  },
  playerNumberText: { fontFamily: Font.bodyBold, fontSize: 12, color: Colors.textDim },

  noSquadEmoji: { fontSize: 48 },
  noSquadTitle: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.text, textAlign: "center" },
  noSquadSub: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, textAlign: "center", lineHeight: 20 },

  // Step 4 setup
  setupScroll: { flexGrow: 1, paddingHorizontal: Spacing.md, paddingVertical: Spacing.lg, gap: Spacing.lg },
  setupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  setupClubName: { fontFamily: Font.bodyBold, fontSize: 15, color: Colors.text },
  setupClubLeague: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  setupSubtitle: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, marginTop: -Spacing.sm },
  setupCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sectionTitle: { fontFamily: Font.bodyBold, fontSize: 15, color: Colors.text },
  sectionDesc: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  chipsRow: { flexGrow: 0 },
  chipsRowContent: { gap: 8, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    maxWidth: 180,
  },
  chipSelected: { backgroundColor: Colors.greenDim, borderColor: Colors.greenBorder },
  chipText: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted },
  chipTextSelected: { color: Colors.green, fontFamily: Font.bodyMedium },
  compChipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  compChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    maxWidth: "100%",
  },
  compChipText: { fontFamily: Font.bodyMedium, fontSize: 13, color: Colors.green, flexShrink: 1 },
  compChipX: { fontFamily: Font.bodyBold, fontSize: 11, color: Colors.green, opacity: 0.7 },
  noCompText: { fontFamily: Font.body, fontSize: 13, color: Colors.textDim, fontStyle: "italic" },
  compInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
  },
  compTextInput: { flex: 1, fontFamily: Font.body, fontSize: 14, color: Colors.text, paddingVertical: 10 },
  compAddBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
  },
  compAddText: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.green, lineHeight: 22 },
});
