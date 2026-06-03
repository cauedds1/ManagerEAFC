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
import { useLang } from "@/hooks/useLang";
import { AUTH } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorBlock } from "@/components/ui/ErrorBlock";
import { FieldLines } from "@/components/ui/FieldLines";
import { CodeInput } from "@/components/ui/CodeInput";

type Step = "form" | "code" | "password" | "done";

export default function ForgotPasswordScreen() {
  const [lang] = useLang();
  const t = AUTH[lang];

  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Step 1 — send code
  async function handleSendCode() {
    setError("");
    if (!email.trim()) { setError(t.errEmailPassword); return; }
    setLoading(true);
    try {
      await apiFetch("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setStep("code");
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

  // Step 2 — verify code
  async function handleVerifyCode(val?: string) {
    const codeToVerify = val ?? code;
    if (codeToVerify.length < 6) return;
    setError("");
    setLoading(true);
    try {
      await apiFetch("/auth/verify-reset-code", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), code: codeToVerify }),
      });
      setStep("password");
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

  // Step 3 — reset password
  async function handleResetPassword() {
    setError("");
    if (newPassword.length < 6) { setError(t.errPasswordLen); return; }
    if (newPassword !== confirmPassword) { setError(t.errPasswordMatch); return; }
    setLoading(true);
    try {
      await apiFetch("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), code, password: newPassword }),
      });
      setStep("done");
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

          {step === "form" && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>{t.forgotTitle}</Text>
                <Text style={styles.subtitle}>{t.forgotSub}</Text>
              </View>
              <View style={styles.form}>
                <Input
                  label={t.labelEmail}
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t.placeholderEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleSendCode}
                />
                {error ? <ErrorBlock message={error} /> : null}
                <Button
                  label={loading ? t.loading : t.forgotBtn}
                  onPress={handleSendCode}
                  loading={loading}
                  disabled={loading}
                />
              </View>
              <View style={styles.footer}>
                <Pressable onPress={() => router.back()} hitSlop={8}>
                  <Text style={styles.footerLink}>{t.backToLogin}</Text>
                </Pressable>
              </View>
            </>
          )}

          {step === "code" && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>{t.emailSentTitle}</Text>
                <Text style={styles.subtitle}>
                  {t.emailSentSub} <Text style={styles.emailHighlight}>{email}</Text>
                </Text>
                <Text style={styles.note}>{t.emailSentNote}</Text>
              </View>
              <View style={styles.form}>
                <CodeInput
                  value={code}
                  onChange={setCode}
                  onComplete={handleVerifyCode}
                />
                {error ? <ErrorBlock message={error} /> : null}
                <Button
                  label={loading ? t.loading : t.verifyCodeBtn}
                  onPress={() => handleVerifyCode()}
                  loading={loading}
                  disabled={loading || code.length < 6}
                />
              </View>
              <View style={styles.footer}>
                <Pressable onPress={() => { setStep("form"); setCode(""); setError(""); }} hitSlop={8}>
                  <Text style={styles.footerLink}>{t.backToLogin}</Text>
                </Pressable>
              </View>
            </>
          )}

          {step === "password" && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>{t.resetTitle}</Text>
                <Text style={styles.subtitle}>{t.resetSub}</Text>
              </View>
              <View style={styles.form}>
                <Input
                  label={t.labelNewPassword}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder={t.placeholderPasswordNew}
                  secureTextEntry
                  returnKeyType="next"
                />
                <Input
                  label={t.labelConfirmPassword}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={t.placeholderPasswordNew}
                  secureTextEntry
                  returnKeyType="done"
                  onSubmitEditing={handleResetPassword}
                />
                {error ? <ErrorBlock message={error} /> : null}
                <Button
                  label={loading ? t.loading : t.resetBtn}
                  onPress={handleResetPassword}
                  loading={loading}
                  disabled={loading}
                />
              </View>
            </>
          )}

          {step === "done" && (
            <>
              <View style={styles.doneContainer}>
                <View style={styles.doneIcon}>
                  <Text style={styles.doneEmoji}>✓</Text>
                </View>
                <Text style={styles.doneTitle}>{t.resetDoneTitle}</Text>
              </View>
              <View style={styles.form}>
                <Button
                  label={t.resetGoToLogin}
                  onPress={() => router.replace("/(auth)/login")}
                />
              </View>
            </>
          )}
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
  emailHighlight: {
    fontFamily: Font.bodyBold,
    color: Colors.text,
  },
  note: {
    fontFamily: Font.body,
    fontSize: 12,
    color: Colors.textDim,
    lineHeight: 18,
    marginTop: 2,
  },
  form: { gap: Spacing.md },
  footer: {
    alignItems: "center",
    marginTop: Spacing.sm,
  },
  footerLink: {
    fontFamily: Font.bodyBold,
    fontSize: 14,
    color: Colors.green,
  },
  doneContainer: {
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.lg,
  },
  doneIcon: {
    width: 72,
    height: 72,
    borderRadius: Radius.full,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  doneEmoji: {
    fontSize: 36,
    color: Colors.green,
    fontFamily: Font.bodyBold,
  },
  doneTitle: {
    fontFamily: Font.bodyBold,
    fontSize: 22,
    color: Colors.text,
    textAlign: "center",
  },
});
