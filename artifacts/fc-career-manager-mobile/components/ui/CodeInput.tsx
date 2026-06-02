import { useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View, Pressable } from "react-native";
import { Colors, Font, Radius } from "@/lib/theme";

interface CodeInputProps {
  length?: number;
  value: string;
  onChange: (val: string) => void;
  onComplete?: (val: string) => void;
}

export function CodeInput({ length = 6, value, onChange, onComplete }: CodeInputProps) {
  const inputRef = useRef<TextInput>(null);
  const digits = value.split("").slice(0, length);

  function handleChange(text: string) {
    const cleaned = text.replace(/\D/g, "").slice(0, length);
    onChange(cleaned);
    if (cleaned.length === length) {
      inputRef.current?.blur();
      onComplete?.(cleaned);
    }
  }

  return (
    <Pressable style={styles.wrapper} onPress={() => inputRef.current?.focus()}>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={handleChange}
        keyboardType="number-pad"
        maxLength={length}
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        style={styles.hidden}
        caretHidden
      />
      <View style={styles.cells}>
        {Array.from({ length }).map((_, i) => {
          const char = digits[i] ?? "";
          const isActive = i === digits.length;
          return (
            <View
              key={i}
              style={[styles.cell, isActive && styles.cellActive, char && styles.cellFilled]}
            >
              <Text style={styles.digit}>{char}</Text>
            </View>
          );
        })}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: "center" },
  hidden: {
    position: "absolute",
    opacity: 0,
    height: 0,
    width: 0,
  },
  cells: {
    flexDirection: "row",
    gap: 8,
  },
  cell: {
    width: 44,
    height: 52,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  cellActive: { borderColor: Colors.borderFocus },
  cellFilled: { borderColor: Colors.greenBorder, backgroundColor: Colors.greenDim },
  digit: {
    fontFamily: Font.bodyBold,
    fontSize: 22,
    color: Colors.text,
    letterSpacing: 0,
  },
});
