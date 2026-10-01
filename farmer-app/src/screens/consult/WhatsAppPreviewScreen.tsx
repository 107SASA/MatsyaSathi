import { useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { LoadingState, ErrorState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useMutation } from "../../hooks/useMutation";
import { getDoctor, createEnquiry } from "../../api/catalog";
import { SUPPORT_WHATSAPP } from "../../config";
import {
  composeEnquiryMessage,
  openWhatsAppEnquiry,
  waMeLink,
  type WhatsAppOutcome,
} from "../../lib/whatsapp";
import { useAuthStore } from "../../store/auth";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { ConsultStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<ConsultStackParamList, "WhatsAppPreview">;

export function WhatsAppPreviewScreen({ navigation, route }: Props) {
  const { doctorId, categoryId } = route.params;
  const farmer = useAuthStore((s) => s.profile);
  const bottomInset = useTabBarContentInset(12);
  const {
    data: doctor,
    error,
    initialLoading,
    refetch,
  } = useAsyncData(() => getDoctor(doctorId), [doctorId]);

  const [fallback, setFallback] = useState<
    Extract<WhatsAppOutcome, { status: "not-installed" | "no-number" }> | null
  >(null);
  const [copied, setCopied] = useState<"number" | "message" | null>(null);

  const category = useMemo(
    () =>
      doctor?.categories.find((c) => c.id === categoryId) ??
      doctor?.categories[0] ??
      null,
    [doctor, categoryId],
  );

  const message =
    doctor && farmer
      ? composeEnquiryMessage({
          doctorName: doctor.name,
          categoryName: category?.name ?? "general consultation",
          farmerName: farmer.name,
          village: farmer.village,
          district: farmer.district,
          state: farmer.state,
          species: farmer.species,
        })
      : "";

  const send = useMutation(async () => {
    if (!doctor) return;
    const resolvedCategoryId = category?.id || categoryId || undefined;
    // 1. Log the enquiry in the backend (free — no WhatsApp Business API).
    await createEnquiry({
      doctorId,
      ...(resolvedCategoryId ? { categoryId: resolvedCategoryId } : {}),
      messagePreview: message.slice(0, 1000),
    });
    // 2. Open a chat with the Matsya Sathi number; the inbox links it back to
    //    this enquiry and routes it to the expert.
    const outcome = await openWhatsAppEnquiry(message, SUPPORT_WHATSAPP);
    if (outcome.status === "opened") {
      navigation.popToTop();
    } else {
      setFallback(outcome);
    }
  });

  const copy = async (what: "number" | "message", value: string) => {
    await Clipboard.setStringAsync(value);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <Screen>
      <AppBar onBack={() => navigation.goBack()} />

      {initialLoading ? (
        <LoadingState />
      ) : error || !doctor || !farmer ? (
        <ErrorState
          message={error?.message ?? "Complete your profile first."}
          onRetry={refetch}
        />
      ) : (
        <View className="flex-1">
          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 16 }}
            showsVerticalScrollIndicator={false}
          >
            <View className="items-center gap-xs">
              <Text className="font-headline text-2xl text-white">Almost there!</Text>
              <Text className="text-center font-body text-sm text-white/80">
                Review your details, then message Matsya Sathi on WhatsApp — our
                team will connect you with the expert.
              </Text>
            </View>

            <GlassCard className="flex-row items-center gap-lg p-lg">
              <Avatar name={doctor.name} uri={doctor.photoUrl} version={doctor.updatedAt} size={72} rounded={18} />
              <View className="flex-1">
                <Text className="font-title text-lg text-white">{doctor.name}</Text>
                <Text className="font-body text-sm italic text-white/70">
                  {doctor.qualification} • {doctor.experienceYears} yrs exp.
                </Text>
                {category ? (
                  <Text className="mt-xs font-label text-xs uppercase tracking-wider text-white/80">
                    {category.name}
                  </Text>
                ) : null}
              </View>
            </GlassCard>

            <View className="flex-row gap-md">
              <InfoCard
                icon="person"
                label="Farmer Identity"
                title={farmer.name}
                sub={`${farmer.village}, ${farmer.state}`}
              />
              <InfoCard
                icon="set-meal"
                label="Species Profile"
                title={farmer.species}
                sub={`${farmer.pondSize} acres`}
              />
            </View>

            <GlassCard className="gap-sm p-lg">
              <View className="flex-row items-center gap-sm">
                <Icon name="chat-bubble-outline" size={18} color="#86efac" />
                <Text className="font-label text-sm text-white/90">Preview Message</Text>
              </View>
              <Text className="font-body text-sm leading-relaxed text-white/90">
                {message}
              </Text>
            </GlassCard>

            <View className="flex-row items-start gap-md rounded-xl border border-glass-border bg-black/10 p-md">
              <Icon name="lock" size={18} color="#93c5fd" />
              <Text className="flex-1 font-body text-xs text-white/80">
                Your enquiry is logged with Matsya Sathi, then WhatsApp opens a chat
                with Matsya Sathi with the message above ready to send. Add your
                problem at the end. We only share these details.
              </Text>
            </View>

            {fallback ? (
              <FallbackCard
                fallback={fallback}
                copied={copied}
                onCopyNumber={() =>
                  fallback.status === "not-installed" &&
                  copy("number", fallback.displayNumber.replace(/\s/g, ""))
                }
                onCopyMessage={() => copy("message", message)}
                onOpenBrowser={() =>
                  Linking.openURL(waMeLink(message, SUPPORT_WHATSAPP))
                }
              />
            ) : null}

            {send.error ? (
              <Text className="font-label text-sm text-error">{send.error.message}</Text>
            ) : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: bottomInset }}>
            <Button
              label={fallback ? "Try WhatsApp again" : "Continue to WhatsApp"}
              icon="chat"
              variant="whatsapp"
              loading={send.loading}
              onPress={() => {
                setFallback(null);
                send.run();
              }}
            />
          </View>
        </View>
      )}
    </Screen>
  );
}

function FallbackCard({
  fallback,
  copied,
  onCopyNumber,
  onCopyMessage,
  onOpenBrowser,
}: {
  fallback: Extract<WhatsAppOutcome, { status: "not-installed" | "no-number" }>;
  copied: "number" | "message" | null;
  onCopyNumber: () => void;
  onCopyMessage: () => void;
  onOpenBrowser: () => void;
}) {
  const configured = fallback.status === "not-installed";
  return (
    <GlassCard strong className="gap-md p-lg" style={{ borderColor: "#ffb4ab" }}>
      <View className="flex-row items-center gap-sm">
        <Icon name="info-outline" size={20} color="#ffb4ab" />
        <Text className="font-title text-base text-white">
          {configured
            ? "WhatsApp isn't installed"
            : "WhatsApp number not configured"}
        </Text>
      </View>

      {configured ? (
        <>
          <Text className="font-body text-sm text-white/85">
            No problem — your enquiry is already logged. Save the Matsya Sathi
            WhatsApp number and message us when you can:
          </Text>
          <View className="items-center rounded-xl border border-white/15 bg-white/10 py-md">
            <Text className="font-headline text-xl text-white">
              {fallback.displayNumber}
            </Text>
          </View>
          <View className="flex-row gap-md">
            <Button
              label={copied === "number" ? "Copied!" : "Copy number"}
              icon={copied === "number" ? "check" : "content-copy"}
              variant="glass"
              onPress={onCopyNumber}
            />
            <Button
              label={copied === "message" ? "Copied!" : "Copy message"}
              icon={copied === "message" ? "check" : "content-copy"}
              variant="glass"
              onPress={onCopyMessage}
            />
          </View>
          <Button
            label="Open wa.me in browser"
            icon="open-in-new"
            iconTrailing
            variant="outline"
            onPress={onOpenBrowser}
          />
        </>
      ) : (
        <Text className="font-body text-sm text-white/85">
          This app build has no Matsya Sathi WhatsApp number configured. Your
          enquiry is logged; our team will follow up with you.
        </Text>
      )}
    </GlassCard>
  );
}

function InfoCard({
  icon,
  label,
  title,
  sub,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  title: string;
  sub: string;
}) {
  return (
    <GlassCard className="flex-1 gap-xs p-md">
      <View className="flex-row items-center gap-xs">
        <Icon name={icon} size={16} color="#93c5fd" />
        <Text className="font-label text-[11px] uppercase tracking-wider text-white/80">
          {label}
        </Text>
      </View>
      <Text className="font-title text-base text-white">{title}</Text>
      <Text className="font-body text-xs text-white/70">{sub}</Text>
    </GlassCard>
  );
}
