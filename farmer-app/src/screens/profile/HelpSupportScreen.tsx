import { useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Button } from "../../components/Button";
import { openWhatsAppEnquiry } from "../../lib/whatsapp";
import { SUPPORT_WHATSAPP } from "../../config";
import { useMutation } from "../../hooks/useMutation";
import { reportIssue } from "../../api/issues";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { ProfileStackParamList } from "../../navigation/types";
import { ocean } from "../../theme";

type Props = NativeStackScreenProps<ProfileStackParamList, "HelpSupport">;

export function HelpSupportScreen({ navigation }: Props) {
  const bottomInset = useTabBarContentInset();
  const [message, setMessage] = useState("");
  const submit = useMutation(() => reportIssue(message.trim()), {
    onSuccess: () => {
      setMessage("");
      Alert.alert(
        "Report sent",
        "The Matsya Sathi admin team has been notified. We will look into it.",
      );
    },
  });

  const ready = message.trim().length >= 10;

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 16 }}>
      <AppBar title="Help & Support" onBack={() => navigation.goBack()} />

      <View className="gap-md px-md">
        <GlassCard className="gap-sm p-lg">
          <Text className="font-title text-lg text-white">Need a hand?</Text>
          <Text className="font-body text-sm leading-relaxed text-white/80">
            Matsya Sathi support can help with login, your farm profile, or
            connecting you to an aqua expert. Report a problem below or message
            us on WhatsApp.
          </Text>
        </GlassCard>

        <GlassCard className="gap-sm p-lg">
          <Text className="font-title text-base text-white">Report a problem</Text>
          <Text className="font-body text-sm text-white/70">
            Describe what went wrong. Admins are notified as soon as you send it.
          </Text>
          <TextInput
            multiline
            value={message}
            onChangeText={setMessage}
            placeholder="Describe the issue in at least 10 characters…"
            placeholderTextColor="rgba(255,255,255,0.45)"
            textAlignVertical="top"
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
          {submit.error ? (
            <Text className="font-label text-xs text-error">
              {submit.error.message}
            </Text>
          ) : null}
          <Button
            label="Send report"
            icon="send"
            loading={submit.loading}
            disabled={!ready}
            onPress={() => submit.run()}
          />
        </GlassCard>

        <Button
          label="Contact on WhatsApp"
          icon="chat"
          variant="whatsapp"
          onPress={() =>
            void openWhatsAppEnquiry(
              "Hello, I need help with the Matsya Sathi farmer app.",
              SUPPORT_WHATSAPP,
            )
          }
        />
      </View>
    </Screen>
  );
}
