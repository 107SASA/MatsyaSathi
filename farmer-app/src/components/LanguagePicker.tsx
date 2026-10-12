import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "./Icon";
import { LANGUAGES, useLanguageStore, useT, type AppLanguage } from "../i18n";

/**
 * Bottom sheet listing every app language in its own script. Replaces the
 * Alert-based picker: Android alerts show at most three buttons.
 */
export function LanguagePicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const t = useT();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const choose = (code: AppLanguage) => {
    setLanguage(code);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 justify-end bg-black/50" onPress={onClose}>
        <Pressable
          className="rounded-t-3xl bg-[#0b4a5c] px-lg pt-md"
          style={{ maxHeight: height * 0.8, paddingBottom: Math.max(insets.bottom, 16) }}
          onPress={() => undefined}
        >
          <View className="mb-sm flex-row items-center justify-between">
            <View className="min-w-0 flex-1">
              <Text className="font-title text-lg text-white">{t("languageTitle")}</Text>
              <Text className="font-body text-sm text-white/70">{t("languageBody")}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} className="h-10 w-10 items-center justify-center rounded-full active:bg-white/10">
              <Icon name="close" size={22} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {LANGUAGES.map((l) => {
              const active = l.code === language;
              return (
                <Pressable
                  key={l.code}
                  onPress={() => choose(l.code)}
                  className={`flex-row items-center justify-between border-b border-white/10 px-sm py-md ${
                    active ? "bg-white/10" : "active:bg-white/5"
                  }`}
                >
                  <View className="min-w-0 flex-1">
                    <Text className="font-body text-lg text-white">{l.native}</Text>
                    {l.native !== l.english ? (
                      <Text className="font-body text-xs text-white/60">{l.english}</Text>
                    ) : null}
                  </View>
                  {active ? <Icon name="check-circle" size={22} color="#44d8f1" /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
