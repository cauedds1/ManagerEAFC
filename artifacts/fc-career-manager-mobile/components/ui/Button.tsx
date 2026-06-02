import { ActivityIndicator, Pressable, StyleSheet, Text, type PressableProps } from "react-native";
import { Colors, Font, Radius } from "@/lib/theme";

type Variant = "primary" | "ghost" | "danger";

interface ButtonProps extends PressableProps {
  label: string;
  variant?: Variant;
  loading?: boolean;
  size?: "md" | "lg";
}

export function Button({
  label,
  variant = "primary",
  loading = false,
  size = "lg",
  disabled,
  style,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      {...props}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        size === "lg" ? styles.sizeLg : styles.sizeMd,
        variant === "primary" && styles.primary,
        variant === "ghost" && styles.ghost,
        variant === "danger" && styles.danger,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        typeof style === "function" ? style({ pressed }) : style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === "primary" ? Colors.green : Colors.text}
          size="small"
        />
      ) : (
        <Text
          style={[
            styles.label,
            variant === "primary" && styles.labelPrimary,
            variant === "ghost" && styles.labelGhost,
            variant === "danger" && styles.labelDanger,
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  sizeLg: { paddingVertical: 14, paddingHorizontal: 20 },
  sizeMd: { paddingVertical: 10, paddingHorizontal: 16 },
  primary: {
    backgroundColor: Colors.greenDim,
    borderColor: Colors.greenBorder,
  },
  ghost: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  danger: {
    backgroundColor: Colors.errorBg,
    borderColor: Colors.errorBorder,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.4 },
  label: {
    fontFamily: Font.bodyBold,
    fontSize: 14,
    letterSpacing: 0.2,
  },
  labelPrimary: { color: Colors.green },
  labelGhost: { color: Colors.textMuted },
  labelDanger: { color: Colors.error },
});
