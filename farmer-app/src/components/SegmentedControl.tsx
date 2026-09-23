import { Pressable, Text, View } from "react-native";

interface Option<T extends string> {
  label: string;
  value: T;
}

interface SegmentedControlProps<T extends string> {
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
}

/** Gender-style segmented picker from the registration mock-up. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <View className="flex-row rounded-xl border border-white/20 bg-white/5 p-1">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            className={`h-10 flex-1 items-center justify-center rounded-lg ${
              active ? "bg-primary-container" : ""
            }`}
          >
            <Text
              className={`font-label text-sm ${active ? "text-white" : "text-white/80"}`}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
