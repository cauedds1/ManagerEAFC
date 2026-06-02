import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/hooks/useLang";
import { AUTH } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorBlock } from "@/components/ui/ErrorBlock";
import { FieldLines } from "@/components/ui/FieldLines";
import type { StoredUser } from "@/lib/storage";

interface LoginResponse {
  token?: string;
  user?: StoredUser;
  error?: string;
}

export default function LoginScreen() {
  const { login } = useAuth();
  const [lang] = useLang();
  const t = AUTH[lang];

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin() {
    setError("");
    if (!email.trim() || !password.trim()) {
      setError(t.errEmailPassword);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (res.error) { setError(res.error); return; }
      if (res.token && res.user) {
        await login(res.token, res.user);
      } else {
        setError(t.errGeneric);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        setError(err.message);
      } else {
        setError(t.errConnect);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <FieldLines />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Logo */}
          <View style={styles.logoRow}>
            <View style={styles.logoIcon}>
              <Text style={styles.logoEmoji}>⚽</Text>
            </View>
            <Text style={styles.logoText}>FC CAREER{"\n"}MANAGER</Text>
          </View>

          {/* Header text */}
          <View style={styles.header}>
            <Text style={styles.title}>{t.loginTitle}</Text>
            <Text style={styles.subtitle}>{t.loginSub}</Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <Input
              label={t.labelEmail}
              value={email}
              onChangeText={setEmail}
              placeholder={t.placeholderEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
            />
            <Input
              label={t.labelPassword}
              value={password}
              onChangeText={setPassword}
              placeholder={t.placeholderPassword}
              secureTextEntry
              returnKeyType="done"
              onSubmitEditing={handleLogin}
            />

            {error ? <ErrorBlock message={error} /> : null}

            <Button
              label={loading ? t.loading : t.loginBtn}
              onPress={handleLogin}
              loading={loading}
              disabled={loading}
            />

            {/* Forgot password */}
            <Pressable
              onPress={() => router.push("/(auth)/forgot-password")}
              style={styles.link}
              hitSlop={8}
            >
              <Text style={styles.linkText}>{t.forgotPasswordLink}</Text>
            </Pressable>
          </View>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>{t.loginNewHere} </Text>
            <Pressable
              onPress={() => router.push("/(auth)/plan-select")}
              hitSlop={8}
            >
              <Text style={styles.footerLink}>{t.loginCreateAccount}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xxl,
    justifyContent: "center",
    gap: Spacing.lg,
  },

  // Logo
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: Spacing.sm,
  },
  logoIcon: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  logoEmoji: { fontSize: 26 },
  logoText: {
    fontFamily: Font.display,
    fontSize: 22,
    color: Colors.green,
    letterSpacing: 1,
    lineHeight: 26,
  },

  // Header
  header: { gap: 6 },
  title: {
    fontFamily: Font.bodyBold,
    fontSize: 24,
    color: Colors.text,
    lineHeight: 30,
  },
  subtitle: {
    fontFamily: Font.body,
    fontSize: 14,
    color: Colors.textMuted,
    lineHeight: 20,
  },

  // Form
  form: { gap: Spacing.md },

  // Links
  link: { alignSelf: "center" },
  linkText: {
    fontFamily: Font.bodyMedium,
    fontSize: 13,
    color: Colors.textMuted,
    textDecorationLine: "underline",
  },

  // Footer
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: Spacing.sm,
  },
  footerText: {
    fontFamily: Font.body,
    fontSize: 14,
    color: Colors.textMuted,
  },
  footerLink: {
    fontFamily: Font.bodyBold,
    fontSize: 14,
    color: Colors.green,
  },
});
