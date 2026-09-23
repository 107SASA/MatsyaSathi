import { useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { imageCandidates, withCacheBust } from "../lib/imageUrl";

interface AvatarProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
  /** Cache-bust when a Drive file is replaced in place (e.g. doctor.updatedAt). */
  version?: string | number | null;
  /** border radius; defaults to a rounded square like the mock-ups */
  rounded?: number | "full";
}

const initials = (name?: string | null) =>
  (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

function InitialsMark({
  name,
  size,
  style,
}: {
  name?: string | null;
  size: number;
  style: object;
}) {
  return (
    <View style={[style, { alignItems: "center", justifyContent: "center" }]}>
      <Text
        style={{
          color: "#ffffff",
          fontFamily: "PlusJakartaSans_600SemiBold",
          fontSize: size * 0.36,
        }}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

/** Doctor / farmer avatar — remote photo when present, initials otherwise. */
export function Avatar({ name, uri, version, size = 64, rounded = 16 }: AvatarProps) {
  const candidates = useMemo(
    () => imageCandidates(uri).map((u) => withCacheBust(u, version)),
    [uri, version],
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [uri, version]);

  const borderRadius = rounded === "full" ? size / 2 : rounded;
  const base = {
    width: size,
    height: size,
    borderRadius,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    backgroundColor: "rgba(255,255,255,0.12)",
  };

  const src = candidates[index];
  if (src) {
    return (
      <Image
        key={src}
        source={{
          uri: src,
          cache: "reload",
          headers: { Accept: "image/*" },
        }}
        style={base}
        resizeMode="cover"
        onError={() => setIndex((i) => i + 1)}
      />
    );
  }
  return <InitialsMark name={name} size={size} style={base} />;
}
