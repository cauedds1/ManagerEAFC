import { StyleSheet, Text, View } from "react-native";
import { Colors, Font, Radius } from "@/lib/theme";

interface ErrorBlockProps {
  message: string;
}

export function ErrorBlock({ message }: ErrorBlockProps) {
  if (!message) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.icon}>⚠️</Text>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
    borderRadius: Radius.sm,
    padding: 12,
  },
  icon: { fontSize: 14, lineHeight: 20 },
  text: {
    flex: 1,
    color: Colors.error,
    fontFamily: Font.body,
    fontSize: 13,
    lineHeight: 20,
  },
});
