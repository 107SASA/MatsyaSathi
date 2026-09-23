import { useState } from "react";
import { Image, Text, View } from "react-native";
import { Icon } from "./Icon";
import { youTubeThumb } from "../lib/youtube";

/**
 * Tutorial preview image. For a YouTube tutorial it shows the real video
 * thumbnail (`img.youtube.com/vi/<id>/hqdefault.jpg`) with a play badge;
 * otherwise a PDF / generic placeholder. Falls back to the placeholder if the
 * remote image fails to load.
 */
export function TutorialThumb({
  youtubeUrl,
  pdfUrl,
  height,
  rounded = 12,
}: {
  youtubeUrl?: string | null;
  pdfUrl?: string | null;
  /** Fixed pixel height. Omit to fill the parent (parent must size it). */
  height?: number;
  rounded?: number;
}) {
  const thumb = youTubeThumb(youtubeUrl);
  const [failed, setFailed] = useState(false);
  const showImage = thumb && !failed;

  return (
    <View
      style={
        height != null
          ? { height, borderRadius: rounded, overflow: "hidden" }
          : { flex: 1, alignSelf: "stretch", borderRadius: rounded, overflow: "hidden" }
      }
      className="w-full bg-white/10"
    >
      {showImage ? (
        <>
          <Image
            source={{ uri: thumb }}
            resizeMode="cover"
            onError={() => setFailed(true)}
            style={{ width: "100%", height: "100%" }}
          />
          <View className="absolute inset-0 items-center justify-center bg-black/25">
            <View className="h-12 w-12 items-center justify-center rounded-full border border-white/40 bg-black/40">
              <Icon name="play-arrow" size={26} color="#ffffff" />
            </View>
          </View>
        </>
      ) : (
        <View className="flex-1 items-center justify-center">
          <Icon
            name={
              youtubeUrl
                ? "play-circle-outline"
                : pdfUrl
                  ? "picture-as-pdf"
                  : "image"
            }
            size={36}
            color="rgba(255,255,255,0.85)"
          />
          {pdfUrl && !youtubeUrl ? (
            <Text className="mt-xs font-label text-xs text-white/70">PDF</Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
