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
              borderWidth: active ? 2 : 1,
              borderColor: active ? "#006971" : "#FFFFFF",
              backgroundColor: "#FFFFFF",
            }}
          >
            <Text
              className="font-label text-xs"
              style={{ color: active ? "#006971" : "#063544" }}
            >
              {chip.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
