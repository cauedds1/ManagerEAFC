import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { apiFetch } from "@/lib/api";
import { useLang } from "@/hooks/useLang";
import { AUTH } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";
import { FieldLines } from "@/components/ui/FieldLines";
import { Button } from "@/components/ui/Button";
import { ErrorBlock } from "@/components/ui/ErrorBlock";

interface PlanEntry {
  planTier: "pro" | "ultra";
  priceId: string;
  unitAmount: number;
  currency: string;
}

function formatPrice(unitAmount: number, currency: string): string {
  const value = (unitAmount / 100).toFixed(2).replace(".", ",");
  if (currency === "brl") return `R$ ${value}`;
  if (currency === "eur") return `€${value}`;
  if (currency === "usd") return `$${value}`;
  return `${currency.toUpperCase()} ${value}`;
}

const PLAN_ORDER: Record<string, number> = { free: 0, pro: 1, ultra: 2 };

export default function PlanSelectScreen() {
  const [lang] = useLang();
  const t = AUTH[lang];

  const [plans, setPlans] = useState<PlanEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<PlanEntry[]>("/stripe/products-with-plan")
      .then(setPlans)
      .catch(() => setError(t.errLoadingPlans))
      .finally(() => setLoading(false));
  }, []);

  function selectFree() {
    router.push("/(auth)/register");
  }

  function selectPaid(plan: PlanEntry) {
    router.push({
      pathname: "/(auth)/register",
      params: {
        planTier: plan.planTier,
        priceId: plan.priceId,
        unitAmount: String(plan.unitAmount),
        currency: plan.currency,
      },
    });
  }

  const tierTagline = (tier: string) => {
    if (tier === "pro") return t.planProTagline;
    if (tier === "ultra") return t.planUltraTagline;
    return t.planFreeTagline;
  };

  const allPlans = [
    { planTier: "free" as const, priceId: "", unitAmount: 0, currency: "" },
    ...plans,
  ].sort((a, b) => (PLAN_ORDER[a.planTier] ?? 9) - (PLAN_ORDER[b.planTier] ?? 9));

  return (
    <SafeAreaView style={styles.safe}>
      <FieldLines />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Logo */}
        <View style={styles.logoRow}>
          <View style={styles.logoIcon}>
            <Text style={styles.logoEmoji}>⚽</Text>
          </View>
          <Text style={styles.logoText}>FC CAREER{"\n"}MANAGER</Text>
        </View>

        <View style={styles.header}>
          <Text style={styles.title}>{t.choosePlanTitle}</Text>
          <Text style={styles.subtitle}>{t.choosePlanSub}</Text>
        </View>

        {loading && (
          <View style={styles.center}>
            <ActivityIndicator color={Colors.green} />
            <Text style={styles.loadingText}>{t.loadingPlans}</Text>
          </View>
        )}

        {!loading && error ? <ErrorBlock message={error} /> : null}

        {!loading && !error && (
          <View style={styles.cards}>
            {allPlans.map((plan) => {
              const isFree = plan.planTier === "free";
              const isUltra = plan.planTier === "ultra";
              const isPro = plan.planTier === "pro";

              return (
                <Pressable
                  key={plan.planTier}
                  style={[
                    styles.card,
                    isPro && styles.cardPro,
                    isUltra && styles.cardUltra,
                  ]}
                  onPress={() => (isFree ? selectFree() : selectPaid(plan))}
                >
                  {isUltra && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>ULTRA</Text>
                    </View>
                  )}

                  <Text
                    style={[
                      styles.planName,
                      (isPro || isUltra) && styles.planNameGreen,
                    ]}
                  >
                    {isFree
                      ? t.planFreeTitle
                      : plan.planTier.toUpperCase()}
                  </Text>

                  <Text style={styles.tagline}>{tierTagline(plan.planTier)}</Text>

                  <Text
                    style={[
                      styles.price,
                      (isPro || isUltra) && styles.priceGreen,
                    ]}
                  >
                    {isFree
                      ? t.free
                      : `${formatPrice(plan.unitAmount, plan.currency)}${t.perMonth}`}
                  </Text>

                  <View
                    style={[
                      styles.selectBtn,
                      (isPro || isUltra) && styles.selectBtnGreen,
                    ]}
                  >
                    <Text
                      style={[
                        styles.selectBtnText,
                        (isPro || isUltra) && styles.selectBtnTextDark,
                      ]}
                    >
                      {isFree ? t.signupBtnFree : t.openCheckout}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.footer}>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={styles.footerLink}>{t.backToLogin}</Text>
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
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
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
    fontSize: 22,
    color: Colors.text,
    lineHeight: 28,
  },
  subtitle: {
    fontFamily: Font.body,
    fontSize: 14,
    color: Colors.textMuted,
  },
  center: { alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.xl },
  loadingText: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted },
  cards: { gap: Spacing.md },
  card: {
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cardPro: {
    borderColor: Colors.greenBorder,
    backgroundColor: Colors.greenDim,
  },
  cardUltra: {
    borderColor: "rgba(245,158,11,0.4)",
    backgroundColor: "rgba(245,158,11,0.06)",
  },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(245,158,11,0.15)",
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.4)",
  },
  badgeText: {
    fontFamily: Font.bodyBold,
    fontSize: 10,
    color: "rgba(245,158,11,0.9)",
    letterSpacing: 1,
  },
  planName: {
    fontFamily: Font.display,
    fontSize: 28,
    color: Colors.text,
    letterSpacing: 1,
  },
  planNameGreen: { color: Colors.green },
  tagline: {
    fontFamily: Font.body,
    fontSize: 13,
    color: Colors.textMuted,
  },
  price: {
    fontFamily: Font.bodyBold,
    fontSize: 20,
    color: Colors.text,
  },
  priceGreen: { color: Colors.green },
  selectBtn: {
    marginTop: Spacing.xs,
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMid,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  selectBtnGreen: {
    backgroundColor: Colors.green,
    borderColor: Colors.green,
  },
  selectBtnText: {
    fontFamily: Font.bodyBold,
    fontSize: 15,
    color: Colors.text,
  },
  selectBtnTextDark: { color: "#09090f" },
  footer: { alignItems: "center" },
  footerLink: {
    fontFamily: Font.bodyBold,
    fontSize: 14,
    color: Colors.green,
  },
});
