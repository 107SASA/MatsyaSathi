import { Image, View, type ViewStyle } from "react-native";

/**
 * Matsya Sathi logo mark.
 * `glass` places a frosted disc *behind* the PNG — the image is never clipped,
 * so there is no second inner circle.
 */
export function Logo({
  size = 72,
  circular = false,
  glass = false,
  style,
}: {
  size?: number;
  circular?: boolean;
  glass?: boolean;
  style?: ViewStyle;
}) {
  const disc = glass ? Math.round(size * 1.48) : size;

  return (
    <View
      style={[
        {
          width: disc,
          height: disc,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      {glass ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: disc,
            height: disc,
            borderRadius: disc / 2,
            backgroundColor: "#FFFFFF",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.95)",
            shadowColor: "#063544",
            shadowOpacity: 0.18,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
            elevation: 4,
          }}
        />
      ) : null}
      <Image
        source={require("../../assets/logo.png")}
        resizeMode="contain"
        style={{
          width: size,
          height: size,
          borderRadius: !glass && circular ? size / 2 : 0,
        }}
      />
    </View>
  );
}
