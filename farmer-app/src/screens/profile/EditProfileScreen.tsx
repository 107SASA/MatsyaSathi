import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Field, FieldUnitPicker } from "../../components/Field";
import { LocationFields, resolveLocation } from "../../components/LocationFields";
import { SegmentedControl } from "../../components/SegmentedControl";
import { Button } from "../../components/Button";
import { Avatar } from "../../components/Avatar";
import { useMutation } from "../../hooks/useMutation";
import { updateMyProfile } from "../../api/farmers";
import { useAuthStore, type Gender } from "../../store/auth";
import { POND_UNITS, fromStoredAcres, toStoredAcres, type PondUnitId } from "../../lib/pondUnits";
import type { ProfileStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<ProfileStackParamList, "EditProfile">;

const GENDERS: { label: string; value: Gender }[] = [
  { label: "Male", value: "MALE" },
  { label: "Female", value: "FEMALE" },
  { label: "Other", value: "OTHER" },
];

export function EditProfileScreen({ navigation }: Props) {
  const profile = useAuthStore((s) => s.profile)!;
  const setProfile = useAuthStore((s) => s.setProfile);

  const [name, setName] = useState(profile.name);
  const [gender, setGender] = useState<Gender>(profile.gender);
  const [location, setLocation] = useState({
    state: profile.state,
    district: profile.district,
    village: profile.village,
  });
  const [locationOk, setLocationOk] = useState(true);
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl ?? "");
  const [species, setSpecies] = useState(profile.species);
  const [unitId, setUnitId] = useState<PondUnitId>("acre");
  const [unitOpen, setUnitOpen] = useState(false);
  const unit = POND_UNITS.find((u) => u.id === unitId) ?? POND_UNITS[0];
  const [pondSize, setPondSize] = useState(fromStoredAcres(profile.pondSize, unit));
  const [density, setDensity] = useState(String(profile.stockingDensity));
  const [submitted, setSubmitted] = useState(false);

  const num = (s: string) => Number(s.replace(/[^\d.]/g, ""));
  const pondAcres = toStoredAcres(pondSize, unit);

  const save = useMutation(
    () => {
      const resolved = resolveLocation(location);
      return updateMyProfile({
        name: name.trim(),
        gender,
        state: resolved?.state ?? location.state.trim(),
        district: resolved?.district ?? location.district.trim(),
        village: location.village.trim(),
        species: species.trim(),
        pondSize: pondAcres,
        stockingDensity: num(density),
        photoUrl: photoUrl.trim() || null,
      });
    },
    {
      onSuccess: (updated) => {
        setProfile(updated);
        navigation.goBack();
      },
    },
  );

  const fe = save.fieldErrors;
  const onSave = () => {
    setSubmitted(true);
    if (name.trim().length < 2 || !locationOk || pondAcres <= 0 || num(density) <= 0) return;
    save.run();
  };

  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
      <AppBar title="Edit profile" onBack={() => navigation.goBack()} />

      <GlassCard className="mt-lg items-center gap-sm p-lg" strong>
        <Avatar
          name={name || profile.name}
          uri={photoUrl || profile.photoUrl}
          version={profile.updatedAt}
          size={96}
          rounded="full"
        />
        <Text className="font-label text-xs text-white/70">Optional profile photo</Text>
      </GlassCard>

      <GlassCard className="mt-lg gap-lg p-lg" strong>
        <Field
          label="Profile photo (Google Drive link)"
          value={photoUrl}
          onChangeText={setPhotoUrl}
          icon="link"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://drive.google.com/file/d/…"
          helper="Paste a Drive share link (Anyone with the link). Leave blank to keep initials."
          error={fe.photoUrl}
        />
        <Field label="Full Name" value={name} onChangeText={setName} error={fe.name} />
        <View className="gap-xs">
          <Text className="px-xs font-label text-sm text-white/90">Gender</Text>
          <SegmentedControl options={GENDERS} value={gender} onChange={setGender} />
        </View>
        <LocationFields
          value={location}
          onChange={setLocation}
          submitted={submitted}
          onValidityChange={setLocationOk}
          initial={{
            state: profile.state,
            district: profile.district,
            village: profile.village,
          }}
        />
        <Field
          label="Primary Species"
          value={species}
          onChangeText={setSpecies}
          error={fe.species}
        />
        <Field
          label="Pond Size"
          value={pondSize}
          onChangeText={setPondSize}
          keyboardType="decimal-pad"
          error={fe.pondSize}
          endAdornment={
            <FieldUnitPicker label={unit.label} onPress={() => setUnitOpen(true)} />
          }
        />
        <Field
          label="Stocking Density"
          value={density}
          onChangeText={setDensity}
          keyboardType="number-pad"
          suffix="seeds/acre"
          error={fe.stockingDensity}
        />

        {save.error && Object.keys(fe).length === 0 ? (
          <Text className="font-label text-sm text-error">{save.error.message}</Text>
        ) : null}

        <Button label="Save changes" loading={save.loading} onPress={onSave} />
      </GlassCard>

      <Modal visible={unitOpen} transparent animationType="fade" onRequestClose={() => setUnitOpen(false)}>
        <Pressable className="flex-1 justify-end bg-black/50" onPress={() => setUnitOpen(false)}>
          <Pressable className="rounded-t-3xl bg-[#0b4a5c] px-lg pb-xl pt-md" onPress={() => undefined}>
            <Text className="mb-sm font-title text-lg text-white">Pond size unit</Text>
            {POND_UNITS.map((u) => (
              <Pressable
                key={u.id}
                onPress={() => {
                  const acres = toStoredAcres(pondSize, unit);
                  setUnitId(u.id);
                  if (acres > 0) setPondSize(fromStoredAcres(acres, u));
                  setUnitOpen(false);
                }}
                className="flex-row items-center justify-between border-b border-white/10 py-md"
              >
                <Text className="font-body text-base text-white">{u.label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
