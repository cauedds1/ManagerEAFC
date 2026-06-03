import { useEffect, useMemo, useState } from "react";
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
import { apiFetch } from "@/lib/api";
import { useCareer } from "@/contexts/CareerContext";
import { useLang } from "@/hooks/useLang";
import { CAREER } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorBlock } from "@/components/ui/ErrorBlock";

interface Club {
  id: number;
  name: string;
  logo?: string;
  league: string;
  country?: string;
}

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

  // Step 2 — Club
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubsLoading, setClubsLoading] = useState(false);
  const [clubSearch, setClubSearch] = useState("");
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);
  const [customMode, setCustomMode] = useState(false);
  const [customClubName, setCustomClubName] = useState("");
  const [customLeague, setCustomLeague] = useState("");

  // Step 3 — Squad preview
  const [squad, setSquad] = useState<SquadPlayer[] | null>(null);
  const [squadLoading, setSquadLoading] = useState(false);

  // Step 4 — Setup
  const [season, setSeason] = useState("");
  const [project, setProject] = useState("");
  const [competitions, setCompetitions] = useState("");

  // Load clubs on step 2
  useEffect(() => {
    if (step === 2 && clubs.length === 0) {
      setClubsLoading(true);
      apiFetch<{ clubs: Club[] }>("/clubs")
        .then((res) => setClubs(res.clubs ?? []))
        .catch(() => {})
        .finally(() => setClubsLoading(false));
    }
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

  const filteredClubs = useMemo(() => {
    if (!clubSearch.trim()) return clubs.slice(0, 30);
    const q = clubSearch.toLowerCase();
    return clubs.filter(
      (c) => c.name.toLowerCase().includes(q) || c.league.toLowerCase().includes(q)
    ).slice(0, 50);
  }, [clubs, clubSearch]);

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

  async function handleCreate() {
    setError("");
    setSaving(true);
    try {
      const club = customMode
        ? { id: 0, name: customClubName.trim(), league: customLeague.trim(), logo: undefined, country: undefined }
        : selectedClub!;

      const competitionList = competitions.split("\n").map((s) => s.trim()).filter(Boolean);

      const id = await createCareer({
        coach: {
          name: coachName.trim(),
          nationality: coachNationality.trim() || undefined,
          age: coachAge ? parseInt(coachAge, 10) : undefined,
        },
        clubId: club.id,
        clubName: club.name,
        clubLogo: (club as Club).logo,
        clubLeague: club.league || undefined,
        clubCountry: club.country || undefined,
        season: season.trim() || undefined,
        projeto: project.trim() || undefined,
        competitions: competitionList.length > 0 ? competitionList : undefined,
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
                    placeholder={t.searchClub}
                    placeholderTextColor={Colors.textDim}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>

                {clubsLoading ? (
                  <View style={styles.center}><ActivityIndicator color={Colors.green} /></View>
                ) : (
                  <FlatList
                    data={filteredClubs}
                    keyExtractor={(c) => String(c.id)}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.clubList}
                    ListHeaderComponent={
                      <Pressable style={styles.customClubRow} onPress={() => { setCustomMode(true); setSelectedClub(null); setError(""); }}>
                        <Text style={styles.customClubText}>{t.customClub}</Text>
                      </Pressable>
                    }
                    renderItem={({ item }) => (
                      <Pressable
                        style={[styles.clubRow, selectedClub?.id === item.id && styles.clubRowSelected]}
                        onPress={() => { setSelectedClub(item); setError(""); }}
                      >
                        {item.logo ? (
                          <Image source={{ uri: item.logo }} style={styles.clubRowLogo} resizeMode="contain" />
                        ) : (
                          <View style={styles.clubRowLogoFallback}><Text style={{ fontSize: 16 }}>⚽</Text></View>
                        )}
                        <View style={styles.clubInfo}>
                          <Text style={styles.clubRowName} numberOfLines={1}>{item.name}</Text>
                          <Text style={styles.clubRowLeague} numberOfLines={1}>{item.league}{item.country ? ` · ${item.country}` : ""}</Text>
                        </View>
                        {selectedClub?.id === item.id && <Text style={styles.checkmark}>✓</Text>}
                      </Pressable>
                    )}
                  />
                )}
              </>
            ) : (
              <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <View style={styles.form}>
                  <Input label={t.customClubName} value={customClubName} onChangeText={setCustomClubName} placeholder="FC Estrela" autoCapitalize="words" returnKeyType="next" />
                  <Input label={t.customLeague} value={customLeague} onChangeText={setCustomLeague} placeholder="Liga Nacional" autoCapitalize="words" returnKeyType="done" />
                  <Pressable onPress={() => { setCustomMode(false); setCustomClubName(""); setCustomLeague(""); }}>
                    <Text style={styles.backToListText}>← {t.searchClub.replace("...", "")}</Text>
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
            {/* Club header */}
            <View style={styles.squadHeader}>
              {currentClubLogo ? (
                <Image source={{ uri: currentClubLogo }} style={styles.squadClubLogo} resizeMode="contain" />
              ) : (
                <View style={styles.squadClubLogoFallback}><Text style={{ fontSize: 28 }}>⚽</Text></View>
              )}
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
                {/* Stats row */}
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

                {/* Players grouped by position */}
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.squadList}>
                  {squadByPos && POS_ORDER.map((pos) => {
                    const group = squadByPos[pos];
                    if (group.length === 0) return null;
                    return (
                      <View key={pos}>
                        <Text style={styles.posGroupLabel}>{posLabel(pos)}</Text>
                        {group.map((player) => (
                          <View key={player.id} style={styles.playerRow}>
                            {player.photo ? (
                              <Image source={{ uri: player.photo }} style={styles.playerPhoto} resizeMode="cover" />
                            ) : (
                              <View style={styles.playerPhotoFallback}><Text style={{ fontSize: 16 }}>👤</Text></View>
                            )}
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
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.stepTitle}>{t.setupStep}</Text>
            <View style={styles.form}>
              <Input label={t.season} value={season} onChangeText={setSeason} placeholder={t.seasonPlaceholder} returnKeyType="next" />
              <Input label={t.project} value={project} onChangeText={setProject} placeholder={t.projectPlaceholder} returnKeyType="next" multiline numberOfLines={3} />
              <Input label={t.competitions} value={competitions} onChangeText={setCompetitions} placeholder={t.competitionsPlaceholder} multiline numberOfLines={4} returnKeyType="done" />
              {error ? <ErrorBlock message={error} /> : null}
              <Button label={saving ? t.creating : t.createCareer} onPress={handleCreate} loading={saving} disabled={saving} />
            </View>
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

  // Club list
  searchBox: {
    margin: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  searchInput: { fontFamily: Font.body, fontSize: 15, color: Colors.text },
  clubList: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xxl, gap: 6 },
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
  clubRowSelected: { borderColor: Colors.greenBorder, backgroundColor: Colors.greenDim },
  clubRowLogo: { width: 36, height: 36 },
  clubRowLogoFallback: {
    width: 36, height: 36, borderRadius: Radius.sm,
    backgroundColor: Colors.greenDim, alignItems: "center", justifyContent: "center",
  },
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
  squadClubLogo: { width: 56, height: 56 },
  squadClubLogoFallback: {
    width: 56, height: 56, borderRadius: Radius.md,
    backgroundColor: Colors.greenDim, alignItems: "center", justifyContent: "center",
  },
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
  playerPhoto: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.surface },
  playerPhotoFallback: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center",
  },
  playerInfo: { flex: 1 },
  playerName: { fontFamily: Font.bodyMedium, fontSize: 14, color: Colors.text },
  playerAge: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted },
  playerNumber: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    alignItems: "center", justifyContent: "center",
  },
  playerNumberText: { fontFamily: Font.bodyBold, fontSize: 12, color: Colors.textDim },

  // No squad
  noSquadEmoji: { fontSize: 48 },
  noSquadTitle: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.text, textAlign: "center" },
  noSquadSub: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, textAlign: "center", lineHeight: 20 },
});
