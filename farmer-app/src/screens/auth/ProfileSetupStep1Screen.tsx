import { useState } from "react";
import { Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Field } from "../../components/Field";
import { LocationFields, resolveLocation } from "../../components/LocationFields";
import { SegmentedControl } from "../../components/SegmentedControl";
import { Button } from "../../components/Button";
import type { AuthStackParamList } from "../../navigation/types";
import type { Gender } from "../../store/auth";

type Props = NativeStackScreenProps<AuthStackParamList, "ProfileSetupStep1">;

const GENDERS: { label: string; value: Gender }[] = [
  { label: "Male", value: "MALE" },
  { label: "Female", value: "FEMALE" },
  { label: "Other", value: "OTHER" },
];

export function ProfileSetupStep1Screen({ navigation, route }: Props) {
  // Pre-filled from the imported roster when this number is on it; the farmer
  // can still edit it, and every other step is unchanged.
  const [name, setName] = useState(route.params?.prefillName ?? "");
  const [gender, setGender] = useState<Gender>("MALE");
  const [location, setLocation] = useState({ state: "", district: "", village: "" });
  const [locationOk, setLocationOk] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const next = () => {
    setSubmitted(true);
    const resolved = resolveLocation(location);
    if (name.trim().length < 2 || !resolved || !locationOk) return;
    navigation.navigate("ProfileSetupStep2", {
      name: name.trim(),
      gender,
      ...resolved,
    });
  };

  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
      <AppBar rightText="Step 1 of 2" />

      <View className="mb-xl mt-lg items-center">
        <View className="mb-md h-20 w-20 items-center justify-center rounded-full border border-white/30 bg-white/20">
          <Icon name="person-add" size={34} />
        </View>
        <Text className="font-headline text-2xl text-white">Welcome, Farmer</Text>
        <Text className="mt-xs text-center font-body text-base text-white/80">
          Set up your profile to start managing your ponds and health logs.
        </Text>
      </View>

      <GlassCard className="gap-lg p-lg" strong>
        <Field
          label="Full Name"
          value={name}
          onChangeText={setName}
          icon="person"
          placeholder="e.g. Ramesh Kumar"
          helper="Use the name associated with your fishing licence."
          error={submitted && name.trim().length < 2 ? "Enter your full name" : undefined}
        />

        <View className="gap-xs">
          <Text className="px-xs font-label text-sm text-white/90">Gender</Text>
          <SegmentedControl options={GENDERS} value={gender} onChange={setGender} />
        </View>

        <LocationFields
          value={location}
          onChange={setLocation}
          submitted={submitted}
          onValidityChange={setLocationOk}
        />

        <Button
          label="Next: Farm Details"
          icon="arrow-forward"
          iconTrailing
          variant="container"
          onPress={next}
        />
      </GlassCard>

      <View className="mt-xl flex-row items-center justify-center gap-xs">
        <Icon name="verified-user" size={14} color="rgba(255,255,255,0.7)" />
        <Text className="font-label text-xs text-white/70">
          Secure & private data storage
        </Text>
      </View>
    </Screen>
  );
}
