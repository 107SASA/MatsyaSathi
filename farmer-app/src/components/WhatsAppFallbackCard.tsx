import { useState } from "react";
import { Linking, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { GlassCard } from "./Glass";
import { Icon } from "./Icon";
import { Button } from "./Button";
import { SUPPORT_WHATSAPP } from "../config";
import { waMeLink, type WhatsAppOutcome } from "../lib/whatsapp";

export type WhatsAppFallback = Extract<
  WhatsAppOutcome,
  { status: "not-installed" | "no-number" }
>;

/**
 * Shown when WhatsApp could not be opened: lets the farmer copy the Matsya
 * Sathi number and the pre-filled message, or try wa.me in a browser.
 */
export function WhatsAppFallbackCard({
  fallback,
  message,
}: {
  fallback: WhatsAppFallback;
  message: string;
}) {
  const [copied, setCopied] = useState<"number" | "message" | null>(null);
  const configured = fallback.status === "not-installed";

  const copy = async (what: "number" | "message", value: string) => {
    await Clipboard.setStringAsync(value);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };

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
            No problem — save the Matsya Sathi WhatsApp number and message us
            when you can:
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
              onPress={() => copy("number", fallback.displayNumber.replace(/\s/g, ""))}
            />
            <Button
              label={copied === "message" ? "Copied!" : "Copy message"}
              icon={copied === "message" ? "check" : "content-copy"}
              variant="glass"
              onPress={() => copy("message", message)}
            />
          </View>
          <Button
            label="Open wa.me in browser"
            icon="open-in-new"
            iconTrailing
            variant="outline"
            onPress={() => Linking.openURL(waMeLink(message, SUPPORT_WHATSAPP))}
          />
        </>
      ) : (
        <Text className="font-body text-sm text-white/85">
          This app build has no Matsya Sathi WhatsApp number configured. Please
          try again after updating the app.
        </Text>
      )}
    </GlassCard>
  );
}
