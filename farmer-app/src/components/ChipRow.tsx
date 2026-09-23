import { Pressable, ScrollView, Text } from "react-native";

export interface Chip {
  label: string;
  value: string;
}

interface ChipRowProps {
  chips: Chip[];
  selected: string;
  onSelect: (value: string) => void;
}

/** Compact horizontally-scrolling filter chips. */
export function ChipRow({ chips, selected, onSelect }: ChipRowProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 4,
        alignItems: "center",
      }}
    >
      {chips.map((chip) => {
        const active = chip.value === selected;
        return (
          <Pressable
            key={chip.value}
            onPress={() => onSelect(chip.value)}
            style={{
              borderRadius: 999,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderWidth: 1,
              borderColor: active ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)",
              backgroundColor: active ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.06)",
            }}
          >
            <Text
              className={`font-label text-xs ${active ? "text-white" : "text-white/75"}`}
            >
              {chip.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
