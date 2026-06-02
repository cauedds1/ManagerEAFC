import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { Colors, Font, Radius } from "@/lib/theme";

interface InputProps extends TextInputProps {
  label?: string;
}

export function Input({ label, style, secureTextEntry, ...props }: InputProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secureTextEntry ?? false);

  return (
    <View style={styles.wrapper}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View style={[styles.container, focused && styles.containerFocused]}>
        <TextInput
          {...props}
          secureTextEntry={hidden}
          placeholderTextColor={Colors.textDim}
          selectionColor={Colors.green}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[styles.input, style]}
        />
        {secureTextEntry && (
          <Pressable onPress={() => setHidden((h) => !h)} style={styles.eye} hitSlop={8}>
            <Text style={styles.eyeText}>{hidden ? "👁" : "🙈"}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  label: {
    fontFamily: Font.bodySemiBold,
    fontSize: 12,
    color: Colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
  },
  containerFocused: { borderColor: Colors.borderFocus },
  input: {
    flex: 1,
    color: Colors.text,
    fontFamily: Font.body,
    fontSize: 15,
    paddingVertical: 13,
  },
  eye: { paddingLeft: 8 },
  eyeText: { fontSize: 16 },
});
