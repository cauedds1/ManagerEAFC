import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useCareer } from "@/contexts/CareerContext";
import { useLang } from "@/hooks/useLang";
import { CAREER } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";

export default function DashboardScreen() {
  const { logout } = useAuth();
  const { activeCareer, clearActiveCareer } = useCareer();
  const [lang] = useLang();
  const t = CAREER[lang];

  async function handleSwitchCareer() {
    await clearActiveCareer();
    router.replace("/career-select");
  }

  if (!activeCareer) return null;

  const { coach, clubName, clubLogo, clubLeague, clubCountry, season, projeto } = activeCareer;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Club banner */}
        <View style={styles.banner}>
          {clubLogo ? (
            <Image source={{ uri: clubLogo }} style={styles.bannerLogo} resizeMode="contain" />
          ) : (
            <View style={styles.bannerLogoFallback}>
              <Text style={styles.bannerEmoji}>⚽</Text>
            </View>
          )}
          <View style={styles.bannerInfo}>
            <Text style={styles.bannerClub} numberOfLines={1}>{clubName}</Text>
            {clubLeague ? <Text style={styles.bannerLeague} numberOfLines={1}>{clubLeague}{clubCountry ? ` · ${clubCountry}` : ""}</Text> : null}
            {season ? (
              <View style={styles.seasonBadge}>
                <Text style={styles.seasonText}>{t.season_label} {season}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Coach card */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>🎽 {t.coachStep}</Text>
          <Text style={styles.cardValue}>{coach.name}</Text>
          {coach.nationality ? <Text style={styles.cardSub}>{coach.nationality}{coach.age ? ` · ${coach.age} anos` : ""}</Text> : null}
        </View>

        {/* Project */}
        {projeto ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>🎯 {t.project}</Text>
            <Text style={styles.cardValue}>{projeto}</Text>
          </View>
        ) : null}

        {/* Competitions */}
        {activeCareer.competitions && activeCareer.competitions.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>🏆 {t.competitions.split(" (")[0]}</Text>
            {activeCareer.competitions.map((comp, i) => (
              <Text key={i} style={styles.cardSub}>• {comp}</Text>
            ))}
          </View>
        ) : null}

        {/* Actions */}
        <View style={styles.actions}>
          <Pressable style={styles.switchBtn} onPress={handleSwitchCareer}>
            <Text style={styles.switchBtnText}>{t.switchCareer}</Text>
          </Pressable>
          <Pressable style={styles.logoutBtnSmall} onPress={logout}>
            <Text style={styles.logoutBtnText}>{t.logoutBtn}</Text>
          </Pressable>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  scroll: {
    flexGrow: 1,
    padding: Spacing.md,
    gap: Spacing.md,
  },

  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    padding: Spacing.md,
  },
  bannerLogo: { width: 72, height: 72 },
  bannerLogoFallback: {
    width: 72,
    height: 72,
    borderRadius: Radius.md,
    backgroundColor: Colors.greenDim,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerEmoji: { fontSize: 36 },
  bannerInfo: { flex: 1, gap: 4 },
  bannerClub: {
    fontFamily: Font.display,
    fontSize: 26,
    color: Colors.text,
    letterSpacing: 0.5,
  },
  bannerLeague: {
    fontFamily: Font.body,
    fontSize: 13,
    color: Colors.textMuted,
  },
  seasonBadge: {
    alignSelf: "flex-start",
    backgroundColor: Colors.greenDim,
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    marginTop: 2,
  },
  seasonText: { fontFamily: Font.bodyBold, fontSize: 11, color: Colors.green },

  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: 6,
  },
  cardLabel: { fontFamily: Font.bodyMedium, fontSize: 12, color: Colors.textMuted },
  cardValue: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.text },
  cardSub: { fontFamily: Font.body, fontSize: 13, color: Colors.textMuted },

  actions: { gap: Spacing.sm, marginTop: Spacing.sm },
  switchBtn: {
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    alignItems: "center",
  },
  switchBtnText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.green },
  logoutBtnSmall: {
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
  },
  logoutBtnText: { fontFamily: Font.bodyMedium, fontSize: 13, color: Colors.textMuted },
});
