import { useRef } from "react";
import { TextInput, View, type NativeSyntheticEvent, type TextInputKeyPressEventData } from "react-native";
import { ocean } from "../theme";

interface OtpInputProps {
  length?: number;
  value: string;
  onChange: (code: string) => void;
  error?: boolean;
}

/**
 * Six-box OTP entry from the mock-up: one cell per digit, auto-advance on type,
 * backspace jumps to the previous cell, and a full paste fans out across cells.
 */
export function OtpInput({ length = 6, value, onChange, error }: OtpInputProps) {
  const refs = useRef<(TextInput | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  const setDigit = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      // deletion
      onChange((value.slice(0, index) + value.slice(index + 1)).slice(0, length));
      return;
    }
    if (clean.length > 1) {
      // paste
      const next = (value.slice(0, index) + clean).slice(0, length);
      onChange(next);
      refs.current[Math.min(next.length, length - 1)]?.focus();
      return;
    }
    const next = (value.slice(0, index) + clean + value.slice(index + 1)).slice(0, length);
    onChange(next);
    if (index < length - 1) refs.current[index + 1]?.focus();
  };

  const onKeyPress = (
    index: number,
    e: NativeSyntheticEvent<TextInputKeyPressEventData>,
  ) => {
    if (e.nativeEvent.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
      onChange(value.slice(0, index - 1));
    }
  };

  return (
    // w-full is load-bearing: the parent card centres its children, which would
    // otherwise shrink this row to its content width and close up the gaps.
    <View className="w-full flex-row justify-between gap-2">
      {digits.map((digit, i) => (
        <TextInput
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={digit}
          onChangeText={(t) => setDigit(i, t)}
          onKeyPress={(e) => onKeyPress(i, e)}
          keyboardType="number-pad"
          maxLength={length}
          returnKeyType="done"
          selectTextOnFocus
          style={{
            // Reference: `w-full h-14` per cell — cells share the row evenly
            // rather than each taking a fixed width.
            flex: 1,
            height: 56,
            textAlign: "center",
            fontSize: 20,
            fontFamily: "PlusJakartaSans_600SemiBold",
            color: ocean.text,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: error ? "#ffb4ab" : "rgba(255,255,255,0.3)",
            backgroundColor: "rgba(255,255,255,0.1)",
          }}
        />
      ))}
    </View>
  );
}
