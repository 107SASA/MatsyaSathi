import { useState } from "react";
import { Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { Logo } from "../../components/Logo";
import { GlassCard } from "../../components/Glass";
import { Field } from "../../components/Field";
import { Button } from "../../components/Button";
import { useMutation } from "../../hooks/useMutation";
import { requestOtp } from "../../api/auth";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

const TEN_DIGITS = /^[6-9]\d{9}$/;

export function LoginScreen({ navigation }: Props) {
  const [phone, setPhone] = useState("");
  const [touched, setTouched] = useState(false);
  const valid = TEN_DIGITS.test(phone);

  const send = useMutation(() => requestOtp(`+91${phone}`), {
    onSuccess: () => navigation.navigate("OtpVerify", { phone: `+91${phone}` }),
  });

  const showError = (touched && phone.length > 0 && !valid) || Boolean(send.error);

  return (
    <Screen scroll center contentStyle={{ paddingHorizontal: 16 }}>
      <View className="items-center gap-sm">
        <View className="mb-sm">
          <Logo size={80} glass />
        </View>
        <Text className="text-center font-headline text-2xl text-white">
          Welcome to Matsya Sathi
        </Text>
        <Text className="text-center font-body text-base text-white/80">
          Enter your mobile number to get started
        </Text>
      </View>

      <GlassCard className="mt-lg w-full gap-lg p-lg" strong>
        <Field
          label="Mobile number"
          prefix="+91"
          value={phone}
          onChangeText={(t) => setPhone(t.replace(/\D/g, "").slice(0, 10))}
          onBlur={() => setTouched(true)}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="98765 43210"
          error={
            showError
              ? send.error?.message || "Please enter a valid 10-digit number"
              : undefined
          }
        />
        <Button
          label="Continue"
          loading={send.loading}
          disabled={!valid}
          onPress={() => {
            setTouched(true);
            send.run();
          }}
        />
        <Text className="text-center font-label text-sm text-white/70">
          We'll send an OTP for verification
        </Text>
      </GlassCard>

      <Text className="mt-xl text-center font-label text-xs text-white/50">
        By continuing you agree to our Terms of Service & Privacy Policy
      </Text>
    </Screen>
  );
}
