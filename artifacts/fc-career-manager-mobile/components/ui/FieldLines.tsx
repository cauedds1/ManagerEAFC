import { StyleSheet, View } from "react-native";
import Svg, { Line, Circle, Path } from "react-native-svg";

export function FieldLines() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
        {/* Center circle */}
        <Circle cx="195" cy="422" r="90" stroke="rgba(0,230,118,0.04)" strokeWidth="1" fill="none" />
        <Circle cx="195" cy="422" r="4" fill="rgba(0,230,118,0.06)" />
        {/* Center line */}
        <Line x1="0" y1="422" x2="390" y2="422" stroke="rgba(0,230,118,0.03)" strokeWidth="1" />
        {/* Outer border */}
        <Path
          d="M20,60 L370,60 L370,784 L20,784 Z"
          stroke="rgba(0,230,118,0.03)"
          strokeWidth="1"
          fill="none"
        />
        {/* Penalty area top */}
        <Path
          d="M100,60 L290,60 L290,160 L100,160 Z"
          stroke="rgba(0,230,118,0.025)"
          strokeWidth="1"
          fill="none"
        />
        {/* Penalty area bottom */}
        <Path
          d="M100,684 L290,684 L290,784 L100,784 Z"
          stroke="rgba(0,230,118,0.025)"
          strokeWidth="1"
          fill="none"
        />
        {/* Corner arcs */}
        <Path d="M20,60 Q30,60 30,70" stroke="rgba(0,230,118,0.04)" strokeWidth="1" fill="none" />
        <Path d="M370,60 Q360,60 360,70" stroke="rgba(0,230,118,0.04)" strokeWidth="1" fill="none" />
        <Path d="M20,784 Q30,784 30,774" stroke="rgba(0,230,118,0.04)" strokeWidth="1" fill="none" />
        <Path d="M370,784 Q360,784 360,774" stroke="rgba(0,230,118,0.04)" strokeWidth="1" fill="none" />
      </Svg>
    </View>
  );
}
