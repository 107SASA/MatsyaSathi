import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Field, FieldUnitPicker } from "../../components/Field";
import { Button } from "../../components/Button";
import { useMutation } from "../../hooks/useMutation";
import { createMyProfile } from "../../api/farmers";
import { useAuthStore } from "../../store/auth";
import { POND_UNITS, toStoredAcres, type PondUnitId } from "../../lib/pondUnits";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "ProfileSetupStep2">;

const SPECIES = [
  { label: "Fish", value: "Fish", icon: "waves" as const },
  { label: "Shrimp", value: "Shrimp", icon: "set-meal" as const },
];

export function ProfileSetupStep2Screen({ navigation, route }: Props) {
  const personal = route.params;
  const setProfile = useAuthStore((s) => s.setProfile);

  const [species, setSpecies] = useState("Fish");
  const [pondSize, setPondSize] = useState("");
  const [unitId, setUnitId] = useState<PondUnitId>("acre");
  const [unitOpen, setUnitOpen] = useState(false);
  const [density, setDensity] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const unit = POND_UNITS.find((u) => u.id === unitId) ?? POND_UNITS[0];
  const numify = (s: string) => Number(s.replace(/[^\d.]/g, ""));
  const pondAcres = toStoredAcres(pondSize, unit);
  const pondValid = pondAcres > 0;
  const densityValid = numify(density) > 0;

  const submit = useMutation(
    () =>
      createMyProfile({
        ...personal,
        species,
        pondSize: pondAcres,
        stockingDensity: numify(density),
      }),
    { onSuccess: (profile) => setProfile(profile) },
  );

  const onSubmit = () => {
    setSubmitted(true);
    if (!pondValid || !densityValid) return;
    submit.run();
  };

  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
      <AppBar onBack={() => navigation.goBack()} rightText="Step 2 of 2" />

      <View className="mb-lg mt-lg items-center">
        <Text className="font-headline text-2xl text-white">Let's set up your farm</Text>
        <Text className="mt-xs text-center font-body text-base text-white/80">
          A few details about what you cultivate.
        </Text>
      </View>

      <View className="mb-xl flex-row items-center gap-sm">
        <View className="h-1 flex-1 rounded-full bg-primary-fixed-dim" />
        <View className="h-8 w-8 items-center justify-center rounded-full bg-primary-fixed-dim">
          <Text className="font-label text-sm text-ocean-deep">2</Text>
        </View>
        <View className="h-1 flex-1 rounded-full bg-white/20" />
      </View>

      <GlassCard className="gap-lg p-lg" strong>
        <View className="gap-xs">
          <View className="flex-row items-center gap-xs px-xs">
            <Icon name="set-meal" size={16} color="#82d3e0" />
            <Text className="font-label text-sm text-white/90">
              Primary Cultivation Species
            </Text>
          </View>
          <View className="flex-row gap-md">
            {SPECIES.map((s) => {
              const active = s.value === species;
              return (
                <Pressable
                  key={s.value}
                  onPress={() => setSpecies(s.value)}
                  className={`flex-1 items-center gap-xs rounded-xl border-2 p-md ${
                    active
                      ? "border-primary-fixed-dim bg-white/10"
                      : "border-white/20 bg-white/5"
                  }`}
                >
                  <Icon
                    name={s.icon}
                    size={30}
                    color={active ? "#82d3e0" : "rgba(255,255,255,0.8)"}
                  />
                  <Text
                    className={`font-label text-sm ${active ? "text-primary-fixed-dim" : "text-white/80"}`}
                  >
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <View className="mb-xs flex-row items-center gap-xs px-xs">
            <Icon name="square-foot" size={16} color="#82d3e0" />
            <Text className="font-label text-sm text-white/90">Total Pond Size</Text>
          </View>
          <Field
            value={pondSize}
            onChangeText={setPondSize}
            keyboardType="decimal-pad"
            placeholder="0.00"
            helper="Common units: Decimal (0.01 Acre) or Hectares"
            error={submitted && !pondValid ? "Enter a pond size greater than 0" : undefined}
            endAdornment={
              <FieldUnitPicker label={unit.label} onPress={() => setUnitOpen(true)} />
            }
          />
        </View>

        <View>
          <View className="mb-xs flex-row items-center gap-xs px-xs">
            <Icon name="groups" size={16} color="#82d3e0" />
            <Text className="font-label text-sm text-white/90">Stocking Density</Text>
          </View>
          <Field
            value={density}
            onChangeText={setDensity}
            keyboardType="number-pad"
            placeholder="e.g., 5000"
            suffix="seeds/acre"
            error={
              submitted && !densityValid ? "Enter a stocking density greater than 0" : undefined
            }
          />
        </View>

        {submit.error ? (
          <Text className="font-label text-sm text-error">{submit.error.message}</Text>
        ) : null}

        <View className="h-[1px] bg-white/10" />

        <View className="gap-md pt-xs">
          <Button
            label="Complete Profile"
            icon="arrow-forward"
            iconTrailing
            variant="container"
            loading={submit.loading}
            onPress={onSubmit}
          />
          <Button
            label="Back to Personal Info"
            variant="outline"
            onPress={() => navigation.goBack()}
          />
        </View>
      </GlassCard>

      <Modal visible={unitOpen} transparent animationType="fade" onRequestClose={() => setUnitOpen(false)}>
        <Pressable
          className="flex-1 justify-end bg-black/50"
          onPress={() => setUnitOpen(false)}
        >
          <Pressable className="rounded-t-3xl bg-[#0b4a5c] px-lg pb-xl pt-md" onPress={() => undefined}>
            <Text className="mb-sm font-title text-lg text-white">Pond size unit</Text>
            {POND_UNITS.map((u) => (
              <Pressable
                key={u.id}
                onPress={() => {
                  setUnitId(u.id);
                  setUnitOpen(false);
                }}
                className="flex-row items-center justify-between border-b border-white/10 py-md"
              >
                <Text className="font-body text-base text-white">{u.label}</Text>
                {u.id === unitId ? (
                  <Icon name="check" size={20} color="#44d8f1" />
                ) : null}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
