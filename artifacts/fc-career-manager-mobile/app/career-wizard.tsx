import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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

const TOTAL_STEPS = 3;

export default function CareerWizardScreen() {
  const [lang] = useLang();
  const t = CAREER[lang];
  const { createCareer, selectCareer, careers } = useCareer();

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

  // Step 3 — Setup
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

  const filteredClubs = useMemo(() => {
    if (!clubSearch.trim()) return clubs.slice(0, 30);
    const q = clubSearch.toLowerCase();
    return clubs.filter(
      (c) => c.name.toLowerCase().includes(q) || c.league.toLowerCase().includes(q)
    ).slice(0, 40);
  }, [clubs, clubSearch]);

  function goNext() {
    setError("");
    if (step === 1) {
      if (!coachName.trim()) { setError(t.errCoachName); return; }
      setStep(2);
    } else if (step === 2) {
      if (!customMode && !selectedClub) { setError(t.errClubName); return; }
      if (customMode && !customClubName.trim()) { setError(t.errClubName); return; }
      setStep(3);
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
        ? { id: 0, name: customClubName.trim(), league: customLeague.trim(), logo: undefined }
        : selectedClub!;

      const competitionList = competitions
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const id = await createCareer({
        coach: {
          name: coachName.trim(),
          nationality: coachNationality.trim() || undefined,
          age: coachAge ? parseInt(coachAge, 10) : undefined,
        },
        clubId: club.id,
        clubName: club.name,
        clubLogo: club.logo,
        clubLeague: club.league || undefined,
        clubCountry: club.country || undefined,
        season: season.trim() || undefined,
        projeto: project.trim() || undefined,
        competitions: competitionList.length > 0 ? competitionList : undefined,
      });

      // Find the created career and select it
      const newCareers = await apiFetch<typeof careers>("/careers", { auth: true });
      const created = newCareers.find((c) => c.id === id);
      if (created) await selectCareer(created);

      router.replace("/(tabs)");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.errCoachName);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        {step > 1 ? (
          <Pressable onPress={goBack} hitSlop={8} style={styles.backBtn}>
            <Text style={styles.backText}>←</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
            <Text style={styles.backText}>←</Text>
          </Pressable>
        )}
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
            <Text style={[styles.stepTitle, { paddingHorizontal: Spacing.md, paddingTop: Spacing.md }]}>{t.clubStep}</Text>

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
                  <View style={styles.center}>
                    <ActivityIndicator color={Colors.green} />
                  </View>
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
                    <Text style={styles.backToListText}>← Voltar à lista de clubes</Text>
                  </Pressable>
                </View>
              </ScrollView>
            )}

            {error ? <View style={{ paddingHorizontal: Spacing.md }}><ErrorBlock message={error} /></View> : null}
            <View style={styles.stepFooter}>
              <Button label={t.next} onPress={goNext} />
            </View>
          </View>
        )}

        {/* ── Step 3: Setup ── */}
        {step === 3 && (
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
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.border,
  },
  dotActive: { backgroundColor: Colors.green, width: 20, borderRadius: 4 },
  dotDone: { backgroundColor: Colors.greenDim, borderWidth: 1, borderColor: Colors.greenBorder },

  scroll: {
    flexGrow: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.lg,
    gap: Spacing.lg,
  },
  stepTitle: {
    fontFamily: Font.display,
    fontSize: 28,
    color: Colors.green,
    letterSpacing: 1,
  },
  form: { gap: Spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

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
  searchInput: {
    fontFamily: Font.body,
    fontSize: 15,
    color: Colors.text,
  },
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
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  clubRowSelected: {
    borderColor: Colors.greenBorder,
    backgroundColor: Colors.greenDim,
  },
  clubInfo: { flex: 1 },
  clubRowName: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.text },
  clubRowLeague: { fontFamily: Font.body, fontSize: 12, color: Colors.textMuted },
  checkmark: { fontFamily: Font.bodyBold, fontSize: 16, color: Colors.green },
  backToListText: { fontFamily: Font.bodyMedium, fontSize: 13, color: Colors.green },
  stepFooter: {
    padding: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
