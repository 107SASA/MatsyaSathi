import Svg, { Path } from "react-native-svg";

/**
 * The four bottom-nav glyphs from Material Symbols Outlined, in both the
 * FILL 0 (outlined) and FILL 1 (filled) variants the design reference uses for
 * inactive vs active tabs — see docs/design-reference/mobile-app/
 * "Home Dashboard - Immersive Ocean Redesign.html".
 *
 * The rest of the app draws icons from MaterialIcons (see ./Icon.tsx), but that
 * set is filled-only, so it can't express the active/inactive distinction. The
 * real font is a variable font whose FILL axis React Native cannot drive, so
 * the paths are inlined here rather than shipping two static font files.
 *
 * Source: @material-symbols/svg-400 (Apache-2.0), viewBox "0 -960 960 960".
 */
export type TabIconName = "home" | "school" | "medical_services" | "person";

const PATHS: Record<TabIconName, { outlined: string; filled: string }> = {
  home: {
    outlined:
      "M220-180h150v-250h220v250h150v-390L480-765 220-570v390Zm-60 60v-480l320-240 320 240v480H530v-250H430v250H160Zm320-353Z",
    filled: "M160-120v-480l320-240 320 240v480H560v-280H400v280H160Z",
  },
  school: {
    outlined:
      "M479-120 189-279v-240L40-600l439-240 441 240v317h-60v-282l-91 46v240L479-120Zm0-308 315-172-315-169-313 169 313 172Zm0 240 230-127v-168L479-360 249-485v170l230 127Zm1-240Zm-1 74Zm0 0Z",
    filled:
      "M860-283v-282L479-360 40-600l439-240 441 240v317h-60ZM479-120 189-279v-210l290 159 290-159v210L479-120Z",
  },
  medical_services: {
    outlined:
      "M140-80q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h180v-100q0-24 18-42t42-18h200q24 0 42 18t18 42v100h180q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm0-60h680v-520H140v520Zm240-580h200v-100H380v100ZM140-140v-520 520Zm310-230v120h60v-120h120v-60H510v-120h-60v120H330v60h120Z",
    filled:
      "M140-80q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h180v-100q0-24 18-42t42-18h200q24 0 42 18t18 42v100h180q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm240-640h200v-100H380v100Zm70 350v120h60v-120h120v-60H510v-120h-60v120H330v60h120Z",
  },
  person: {
    outlined:
      "M372-523q-42-42-42-108t42-108q42-42 108-42t108 42q42 42 42 108t-42 108q-42 42-108 42t-108-42ZM160-160v-94q0-38 19-65t49-41q67-30 128.5-45T480-420q62 0 123 15.5T731-360q31 14 50 41t19 65v94H160Zm60-60h520v-34q0-16-9.5-30.5T707-306q-64-31-117-42.5T480-360q-57 0-111 11.5T252-306q-14 7-23 21.5t-9 30.5v34Zm324.5-346.5Q570-592 570-631t-25.5-64.5Q519-721 480-721t-64.5 25.5Q390-670 390-631t25.5 64.5Q441-541 480-541t64.5-25.5ZM480-631Zm0 411Z",
    filled:
      "M372-523q-42-42-42-108t42-108q42-42 108-42t108 42q42 42 42 108t-42 108q-42 42-108 42t-108-42ZM160-160v-94q0-38 19-65t49-41q67-30 128.5-45T480-420q62 0 123 15.5T731-360q31 14 50 41t19 65v94H160Z",
  },
};

interface TabIconProps {
  name: TabIconName;
  /** FILL 1 (active tab) when true, FILL 0 (outlined) when false. */
  filled?: boolean;
  size?: number;
  color: string;
}

export function TabIcon({ name, filled = false, size = 24, color }: TabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 -960 960 960">
      <Path d={PATHS[name][filled ? "filled" : "outlined"]} fill={color} />
    </Svg>
  );
}
