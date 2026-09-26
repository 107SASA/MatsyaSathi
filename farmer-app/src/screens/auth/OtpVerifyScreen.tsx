import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Button } from "../../components/Button";
import { OtpInput } from "../../components/OtpInput";
import { useCountdown } from "../../hooks/useCountdown";
import { useMutation } from "../../hooks/useMutation";
import { requestOtp, verifyOtp } from "../../api/auth";
import { getMyProfile } from "../../api/farmers";
import { useAuthStore } from "../../store/auth";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "OtpVerify">;

const prettyPhone = (p: string) =>
  p.replace(/^(\+91)(\d{5})(\d{5})$/, "$1 $2 $3");

export function OtpVerifyScreen({ navigation, route }: Props) {
  const { phone } = route.params;
  const [code, setCode] = useState("");
  const timer = useCountdown(30);
  const setSession = useAuthStore((s) => s.setSession);
  const setProfile = useAuthStore((s) => s.setProfile);

  const verify = useMutation(
    async () => {
      const res = await verifyOtp(phone, code);
      setSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        phone,
        farmer: res.farmer,
      });
      if (res.registered) {
        try {
          const profile = await getMyProfile();
          setProfile(profile); // RootNavigator switches to the app tabs
          return;
        } catch {
          /* profile row missing — fall through to onboarding */
        }
      }
      navigation.navigate("ProfileSetupStep1", { prefillName: res.prefillName });
    },
    { onError: () => setCode("") },
  );

  const resend = useMutation(() => requestOtp(phone), {
    onSuccess: () => {
      setCode("");
      timer.restart(30);
    },
  });

  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
      <AppBar onBack={() => navigation.goBack()} />

      <GlassCard className="mt-lg w-full items-center p-lg" strong>
        <View className="mb-lg h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-white/10">
          <Icon name="verified-user" size={44} color="#82d3e0" />
        </View>

        <Text className="font-headline text-2xl text-white">Verify Number</Text>
        <Text className="mt-xs mb-lg text-center font-body text-base text-white/80">
          Enter the 6-digit code sent to{" "}
          <Text className="font-body-medium text-white">{prettyPhone(phone)}</Text>
        </Text>

        <OtpInput value={code} onChange={setCode} error={Boolean(verify.error)} />

        {verify.error ? (
          <Text className="mt-md font-label text-sm text-error">
            {verify.error.message}
          </Text>
        ) : null}

        <View className="my-lg items-center">
          {timer.done ? (
            <Pressable onPress={() => resend.run()} disabled={resend.loading}>
              <Text className="font-label text-sm text-white/90">
                Didn't receive the code?{" "}
                <Text className="font-label text-primary-fixed-dim">
                  {resend.loading ? "Sending…" : "Resend OTP"}
                </Text>
              </Text>
            </Pressable>
          ) : (
            <Text className="font-label text-sm text-white/80">
              Resend code in{" "}
              <Text className="font-label text-primary-fixed-dim">{timer.label}</Text>
            </Text>
          )}
        </View>

        <Button
          label="Verify & Continue"
          icon="arrow-forward"
          iconTrailing
          loading={verify.loading}
          disabled={code.length !== 6}
          onPress={() => verify.run()}
        />
      </GlassCard>

      <Text className="mt-lg text-center font-body text-sm text-white/60">
        By continuing, you agree to our terms of service and privacy policy.
      </Text>
    </Screen>
  );
}
