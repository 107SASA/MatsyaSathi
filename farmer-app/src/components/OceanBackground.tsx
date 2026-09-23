import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ocean } from "../theme";
import { Bubbles } from "./Bubbles";

/**
 * The "Immersive Ocean" backdrop shared by every screen.
 *
 * The original Stitch files paint a WebGL fragment-shader ocean; we drop that
 * (GPU + battery cost on phones) and rebuild the read with:
 *   - a three-stop vertical `expo-linear-gradient` (the water column)
 *   - a soft top-down "light from the surface" overlay
 *   - <Bubbles> rising bottom → top (Reanimated), like the mock-up's `.bubble`
 */
export function OceanBackground({
  children,
  bubbles = true,
}: {
  children: ReactNode;
  /** Disable the rising bubbles (e.g. very dense screens). Default on. */
  bubbles?: boolean;
}) {
  return (
    <LinearGradient
      colors={ocean.gradient}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={{ flex: 1 }}
    >
      {/* light filtering down from the surface */}
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.45 }}
        style={StyleSheet.absoluteFill}
      />

      {/* one faint, far-off glow for depth (kept very subtle) */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: "12%",
          right: -140,
          width: 320,
          height: 320,
          borderRadius: 999,
          backgroundColor: "rgba(255,255,255,0.04)",
        }}
      />

      {bubbles ? <Bubbles /> : null}

      {children}
    </LinearGradient>
  );
}
