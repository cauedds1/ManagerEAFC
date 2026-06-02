import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/hooks/useLang";
import { Colors, Font, Spacing } from "@/lib/theme";

export default function DashboardPlaceholder() {
  const { user, logout } = useAuth();
  const [lang] = useLang();

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <Text style={styles.emoji}>⚽</Text>
        <Text style={styles.title}>Bem-vindo, {user?.name ?? "jogador"}!</Text>
        <Text style={styles.sub}>Dashboard em construção — Fase 2</Text>
        <Text style={styles.lang}>Idioma: {lang.toUpperCase()}</Text>
        <Pressable onPress={logout} style={styles.btn}>
          <Text style={styles.btnText}>Sair</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.md,
    gap: Spacing.md,
  },
  emoji: { fontSize: 48 },
  title: { fontFamily: Font.bodyBold, fontSize: 20, color: Colors.text, textAlign: "center" },
  sub: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, textAlign: "center" },
  lang: { fontFamily: Font.bodyMedium, fontSize: 12, color: Colors.green },
  btn: {
    marginTop: Spacing.lg,
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  btnText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.textMuted },
});
