import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useCareer, type Career } from "@/contexts/CareerContext";
import { useLang } from "@/hooks/useLang";
import { CAREER } from "@/lib/i18n";
import { Colors, Font, Radius, Spacing } from "@/lib/theme";

function CareerCard({
  career,
  onSelect,
  onDelete,
}: {
  career: Career;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <Pressable style={styles.card} onPress={onSelect}>
      {/* Club logo */}
      <View style={styles.cardLeft}>
        {career.clubLogo ? (
          <Image source={{ uri: career.clubLogo }} style={styles.clubLogo} resizeMode="contain" />
        ) : (
          <View style={styles.clubLogoFallback}>
            <Text style={styles.clubLogoEmoji}>⚽</Text>
          </View>
        )}
      </View>

      {/* Info */}
      <View style={styles.cardBody}>
        <View style={styles.cardRow}>
          <Text style={styles.clubName} numberOfLines={1}>{career.clubName}</Text>
          {career.season ? (
            <View style={styles.seasonBadge}>
              <Text style={styles.seasonText}>{career.season}</Text>
            </View>
          ) : null}
        </View>
        {career.clubLeague ? (
          <Text style={styles.league} numberOfLines={1}>{career.clubLeague}</Text>
        ) : null}
        <Text style={styles.coach} numberOfLines={1}>
          🎽 {career.coach.name}
          {career.coach.nationality ? ` · ${career.coach.nationality}` : ""}
        </Text>
      </View>

      {/* Delete */}
      <Pressable style={styles.deleteBtn} onPress={onDelete} hitSlop={8}>
        <Text style={styles.deleteIcon}>✕</Text>
      </Pressable>
    </Pressable>
  );
}

export default function CareerSelectScreen() {
  const { logout } = useAuth();
  const { careers, careersLoading, selectCareer, deleteCareer, loadCareers } = useCareer();
  const [lang] = useLang();
  const t = CAREER[lang];

  const [confirmDelete, setConfirmDelete] = useState<Career | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleSelect(career: Career) {
    await selectCareer(career);
    router.replace("/(tabs)");
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteCareer(confirmDelete.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t.myCareers}</Text>
        <Pressable style={styles.newBtn} onPress={() => router.push("/career-wizard")}>
          <Text style={styles.newBtnText}>+ {t.newCareer}</Text>
        </Pressable>
      </View>

      {careersLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.green} />
          <Text style={styles.loadingText}>{t.loadingCareers}</Text>
        </View>
      ) : careers.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyEmoji}>⚽</Text>
          <Text style={styles.emptyTitle}>{t.emptyTitle}</Text>
          <Text style={styles.emptySub}>{t.emptySub}</Text>
          <Pressable style={styles.createFirstBtn} onPress={() => router.push("/career-wizard")}>
            <Text style={styles.createFirstText}>{t.createFirst}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={careers}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <CareerCard
              career={item}
              onSelect={() => handleSelect(item)}
              onDelete={() => setConfirmDelete(item)}
            />
          )}
        />
      )}

      {/* Logout */}
      <View style={styles.footer}>
        <Pressable onPress={logout} hitSlop={8}>
          <Text style={styles.logoutText}>{t.logoutBtn}</Text>
        </Pressable>
      </View>

      {/* Delete confirmation modal */}
      <Modal transparent visible={!!confirmDelete} animationType="fade" onRequestClose={() => setConfirmDelete(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{t.confirmDeleteTitle}</Text>
            <Text style={styles.modalSub}>
              {confirmDelete?.clubName} — {t.confirmDeleteSub}
            </Text>
            <View style={styles.modalBtns}>
              <Pressable style={styles.cancelBtn} onPress={() => setConfirmDelete(null)}>
                <Text style={styles.cancelBtnText}>{t.cancel}</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleDelete} disabled={deleting}>
                {deleting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.confirmBtnText}>{t.confirm}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },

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
  headerTitle: {
    fontFamily: Font.bodyBold,
    fontSize: 20,
    color: Colors.text,
  },
  newBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.full,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
  },
  newBtnText: {
    fontFamily: Font.bodyBold,
    fontSize: 13,
    color: Colors.green,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
  },
  loadingText: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted },
  emptyEmoji: { fontSize: 56 },
  emptyTitle: { fontFamily: Font.bodyBold, fontSize: 20, color: Colors.text, textAlign: "center" },
  emptySub: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, textAlign: "center", lineHeight: 20 },
  createFirstBtn: {
    marginTop: Spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: Radius.full,
    backgroundColor: Colors.green,
  },
  createFirstText: { fontFamily: Font.bodyBold, fontSize: 15, color: "#09090f" },

  list: { padding: Spacing.md, gap: Spacing.md },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cardLeft: {},
  clubLogo: { width: 52, height: 52 },
  clubLogoFallback: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: Colors.greenDim,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  clubLogoEmoji: { fontSize: 26 },
  cardBody: { flex: 1, gap: 4 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  clubName: { fontFamily: Font.bodyBold, fontSize: 16, color: Colors.text, flex: 1 },
  seasonBadge: {
    backgroundColor: Colors.greenDim,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: Colors.greenBorder,
  },
  seasonText: { fontFamily: Font.bodyBold, fontSize: 11, color: Colors.green },
  league: { fontFamily: Font.body, fontSize: 13, color: Colors.textMuted },
  coach: { fontFamily: Font.body, fontSize: 12, color: Colors.textDim },
  deleteBtn: { padding: 4 },
  deleteIcon: { fontSize: 16, color: Colors.textDim },

  footer: { alignItems: "center", paddingVertical: Spacing.md },
  logoutText: { fontFamily: Font.bodyMedium, fontSize: 13, color: Colors.textMuted },

  // Modal
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.md,
  },
  modal: {
    width: "100%",
    backgroundColor: Colors.card,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.borderMid,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  modalTitle: { fontFamily: Font.bodyBold, fontSize: 18, color: Colors.text },
  modalSub: { fontFamily: Font.body, fontSize: 14, color: Colors.textMuted, lineHeight: 20 },
  modalBtns: { flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
  },
  cancelBtnText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.textMuted },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
    alignItems: "center",
  },
  confirmBtnText: { fontFamily: Font.bodyBold, fontSize: 14, color: Colors.error },
});
