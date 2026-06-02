import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Colors, Font, Spacing } from "@/lib/theme";

// Fase 1C — implementação completa pendente
export default function ForgotPasswordScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <Text style={styles.emoji}>🔑</Text>
        <Text style={styles.title}>Redefinir senha</Text>
        <Text style={styles.sub}>Em implementação — Fase 1C</Text>
        <Pressable onPress={() => router.back()} style={styles.btn}>
          <Text style={styles.btnText}>← Voltar</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: Spacing.md },
  emoji: { fontSize: 40 },
  title: { fontFamily: Font.bodyBold, fontSize: 20, color: Colors.text },
  sub: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted },
  btn: { marginTop: Spacing.md, padding: 12 },
  btnText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.green },
});
