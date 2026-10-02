import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Button } from "../../components/Button";
import {
  WhatsAppFallbackCard,
  type WhatsAppFallback,
} from "../../components/WhatsAppFallbackCard";
import { composeSupportMessage, openWhatsAppEnquiry } from "../../lib/whatsapp";
import { SUPPORT_WHATSAPP } from "../../config";
import { useAuthStore } from "../../store/auth";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { ProfileStackParamList } from "../../navigation/types";
import { ocean } from "../../theme";

type Props = NativeStackScreenProps<ProfileStackParamList, "HelpSupport">;

/**
 * Support goes through the Matsya Sathi WhatsApp number: the AI assistant
 * answers first and hands off to the team, who see the chat in the admin
 * WhatsApp inbox.
 */
export function HelpSupportScreen({ navigation }: Props) {
  const bottomInset = useTabBarContentInset();
  const farmer = useAuthStore((s) => s.profile);
  const [problem, setProblem] = useState("");
  const [fallback, setFallback] = useState<WhatsAppFallback | null>(null);
  const [opening, setOpening] = useState(false);

  const message = composeSupportMessage(problem, farmer);

  const openChat = async () => {
    setFallback(null);
    setOpening(true);
    try {
      const outcome = await openWhatsAppEnquiry(message, SUPPORT_WHATSAPP);
      if (outcome.status === "opened") setProblem("");
      else setFallback(outcome);
    } finally {
      setOpening(false);
    }
  };

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 16 }}>
      <AppBar title="Help & Support" onBack={() => navigation.goBack()} />

      <View className="gap-md px-md">
        <GlassCard className="gap-sm p-lg">
          <Text className="font-title text-lg text-white">Need a hand?</Text>
          <Text className="font-body text-sm leading-relaxed text-white/80">
            Message Matsya Sathi on WhatsApp for help with login, your farm
            profile, the app, or your fish and shrimp. Our assistant replies
            right away and brings in the team when needed.
          </Text>
        </GlassCard>

        <GlassCard className="gap-sm p-lg">
          <Text className="font-title text-base text-white">Describe your problem</Text>
          <Text className="font-body text-sm text-white/70">
            Optional — it is added to your WhatsApp message so we can help faster.
          </Text>
          <TextInput
            multiline
            value={problem}
            onChangeText={setProblem}
            placeholder="What went wrong, or what do you need help with?"
            placeholderTextColor="rgba(255,255,255,0.45)"
            textAlignVertical="top"
            maxLength={1000}
            style={{
              minHeight: 120,
              color: ocean.text,
              fontFamily: "Manrope_400Regular",
              fontSize: 16,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.2)",
              backgroundColor: "rgba(255,255,255,0.1)",
              borderRadius: 12,
              padding: 12,
            }}
          />
          <Button
            label={fallback ? "Try WhatsApp again" : "Continue on WhatsApp"}
            icon="chat"
            variant="whatsapp"
            loading={opening}
            onPress={() => void openChat()}
          />
        </GlassCard>

        {fallback ? <WhatsAppFallbackCard fallback={fallback} message={message} /> : null}
      </View>
    </Screen>
  );
}
