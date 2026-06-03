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
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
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

interface RegisterFreeResponse {
  token?: string;
  user?: StoredUser;
  error?: string;
}

interface CheckoutResponse {
  url?: string;
  error?: string;
}

type Step = "form" | "paid-success" | "paid-cancel";

export default function RegisterScreen() {
  const { login } = useAuth();
  const [lang] = useLang();
  const t = AUTH[lang];

  const params = useLocalSearchParams<{
    planTier?: string;
    priceId?: string;
    unitAmount?: string;
    currency?: string;
  }>();

  const isPaid = !!params.priceId;
  const planLabel = params.planTier ? params.planTier.toUpperCase() : "";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<Step>("form");

  async function handleFreeRegister() {
    setError("");
    if (!name.trim()) { setError(t.errName); return; }
    if (!email.trim()) { setError(t.errEmailPassword); return; }
    if (password.length < 6) { setError(t.errPasswordLen); return; }
    setLoading(true);
    try {
      const res = await apiFetch<RegisterFreeResponse>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password, lang }),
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

  async function handlePaidRegister() {
    setError("");
    if (!name.trim()) { setError(t.errName); return; }
    if (!email.trim()) { setError(t.errEmailPassword); return; }
    if (password.length < 6) { setError(t.errPasswordLen); return; }
    setLoading(true);
    try {
      const res = await apiFetch<CheckoutResponse>("/stripe/checkout-register", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          priceId: params.priceId,
          successUrl: "fccareerhub://checkout-success",
          cancelUrl: "fccareerhub://checkout-cancel",
        }),
      });
      if (res.error) { setError(res.error); return; }
      if (!res.url) { setError(t.errGeneric); return; }

      const result = await WebBrowser.openAuthSessionAsync(res.url, "fccareerhub://");
      if (result.type === "success" && result.url.startsWith("fccareerhub://checkout-success")) {
        setStep("paid-success");
      } else if (result.type === "cancel" || (result.type === "success" && result.url.startsWith("fccareerhub://checkout-cancel"))) {
        setStep("paid-cancel");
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

  // Paid success screen
  if (step === "paid-success") {
    return (
      <SafeAreaView style={styles.safe}>
        <FieldLines />
        <View style={styles.center}>
          <View style={styles.successIcon}>
            <Text style={styles.successEmoji}>✓</Text>
          </View>
          <Text style={styles.successTitle}>{t.checkoutSuccessTitle}</Text>
          <Text style={styles.successSub}>{t.checkoutSuccessSub}</Text>
          <Button
            label={t.loginBtn}
            onPress={() => router.replace("/(auth)/login")}
            style={styles.successBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  // Paid cancel screen
  if (step === "paid-cancel") {
    return (
      <SafeAreaView style={styles.safe}>
        <FieldLines />
        <View style={styles.center}>
          <Text style={styles.cancelTitle}>{t.checkoutCancelMsg}</Text>
          <Button
            label={t.backToPlans}
            onPress={() => router.replace("/(auth)/plan-select")}
            style={styles.successBtn}
          />
          <Pressable onPress={() => router.replace("/(auth)/register")} hitSlop={8}>
            <Text style={styles.footerLink}>{t.signupBtnFree}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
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

          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>{t.signupTitle}</Text>
            <Text style={styles.subtitle}>
              {isPaid ? `${planLabel} — ${t.signupSubPaid}` : t.signupSubFree}
            </Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <Input
              label={t.labelName}
              value={name}
              onChangeText={setName}
              placeholder={t.placeholderName}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="next"
            />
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
              placeholder={t.placeholderPasswordNew}
              secureTextEntry
              returnKeyType="done"
              onSubmitEditing={isPaid ? handlePaidRegister : handleFreeRegister}
            />

            {error ? <ErrorBlock message={error} /> : null}

            <Button
              label={loading ? t.loading : (isPaid ? t.signupBtnPaid : t.signupBtnFree)}
              onPress={isPaid ? handlePaidRegister : handleFreeRegister}
              loading={loading}
              disabled={loading}
            />
          </View>

          {/* Footer */}
          <View style={styles.footer}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
            >
              <Text style={styles.footerLink}>{t.backToLogin}</Text>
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
  form: { gap: Spacing.md },
  footer: { alignItems: "center", marginTop: Spacing.sm },
  footerLink: {
    fontFamily: Font.bodyBold,
    fontSize: 14,
    color: Colors.green,
  },

  // Success / cancel states
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  successIcon: {
    width: 72,
    height: 72,
    borderRadius: Radius.full,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  successEmoji: {
    fontSize: 36,
    color: Colors.green,
    fontFamily: Font.bodyBold,
  },
  successTitle: {
    fontFamily: Font.bodyBold,
    fontSize: 22,
    color: Colors.text,
    textAlign: "center",
  },
  successSub: {
    fontFamily: Font.body,
    fontSize: 14,
    color: Colors.textMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  successBtn: { width: "100%" },
  cancelTitle: {
    fontFamily: Font.body,
    fontSize: 15,
    color: Colors.textMuted,
    textAlign: "center",
    lineHeight: 22,
  },
});
