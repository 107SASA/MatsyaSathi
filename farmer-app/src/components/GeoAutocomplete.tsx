import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Field } from "./Field";
import { Icon, type IconName } from "./Icon";

type Props = {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  suggestions: string[];
  icon?: IconName;
  placeholder?: string;
  helper?: string;
  error?: string;
  disabled?: boolean;
  emptyMessage?: string;
  loading?: boolean;
};

/**
 * Type-ahead that filters a known list as the farmer types, then requires a
 * real match (or an explicit tap) before the value is accepted.
 */
export function GeoAutocomplete({
  label,
  value,
  onChangeText,
  suggestions,
  icon = "place",
  placeholder,
  helper,
  error,
  disabled,
  emptyMessage = "No matching place. Check the spelling.",
  loading = false,
}: Props) {
  const [open, setOpen] = useState(false);

  const shown = useMemo(() => suggestions.slice(0, 8), [suggestions]);
  const showList =
    open &&
    !disabled &&
    !loading &&
    (value.trim().length > 0 || suggestions.length <= 12);
  const noHits = showList && shown.length === 0 && value.trim().length > 0;
  // While the farmer is typing, the live list / "no match" hint is the feedback;
  // the submit-time error comes back once the field loses focus.
  const fieldError = open && !disabled ? undefined : error;

  return (
    <View className="z-10">
      <Field
        label={label}
        value={value}
        onChangeText={(t) => {
          onChangeText(t);
          setOpen(true);
        }}
        icon={icon}
        placeholder={placeholder}
        helper={helper}
        error={fieldError}
        editable={!disabled}
        autoCorrect={false}
        autoCapitalize="words"
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Let the suggestion press land before the list unmounts.
          setTimeout(() => setOpen(false), 180);
        }}
      />
      {showList && shown.length > 0 ? (
        <View className="mt-xs overflow-hidden rounded-xl border border-white/20 bg-[#0b4a5c]/95">
          {shown.map((item) => (
            <Pressable
              key={item}
              onPress={() => {
                onChangeText(item);
                setOpen(false);
              }}
              className="flex-row items-center gap-sm border-b border-white/10 px-md py-sm last:border-b-0 active:bg-white/10"
            >
              <Icon name="place" size={16} color="rgba(255,255,255,0.7)" />
              <Text className="flex-1 font-body text-base text-white">{item}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {noHits ? (
        <View className="mt-xs flex-row items-center gap-xs px-xs">
          <Icon name="error-outline" size={14} color="#ffb4ab" />
          <Text className="flex-1 font-label text-xs text-error">{emptyMessage}</Text>
        </View>
      ) : null}
    </View>
  );
}
