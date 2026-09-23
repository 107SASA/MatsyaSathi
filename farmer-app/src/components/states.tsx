import { ActivityIndicator, Text, View } from "react-native";
import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";

export function LoadingState({ label }: { label?: string }) {
  return (
    <View className="flex-1 items-center justify-center gap-md py-3xl">
      <ActivityIndicator color="#ffffff" size="large" />
      {label ? <Text className="font-body text-base text-white/70">{label}</Text> : null}
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View className="flex-1 items-center justify-center gap-md px-lg py-3xl">
      <Icon name="cloud-off" size={40} color="rgba(255,255,255,0.7)" />
      <Text className="text-center font-body text-base text-white/80">
        {message || "Something went wrong."}
      </Text>
      {onRetry ? (
        <Button label="Try again" variant="glass" fullWidth={false} onPress={onRetry} />
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon = "inbox",
  title,
  subtitle,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
}) {
  return (
    <View className="flex-1 items-center justify-center gap-sm px-lg py-3xl">
      <Icon name={icon} size={40} color="rgba(255,255,255,0.6)" />
      <Text className="text-center font-title text-lg text-white">{title}</Text>
      {subtitle ? (
        <Text className="text-center font-body text-sm text-white/70">{subtitle}</Text>
      ) : null}
    </View>
  );
}
