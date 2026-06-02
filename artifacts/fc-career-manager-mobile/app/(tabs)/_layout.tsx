import { Tabs } from "expo-router";
import { Colors } from "@/lib/theme";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: Colors.bg, borderTopColor: Colors.border },
        tabBarActiveTintColor: Colors.green,
        tabBarInactiveTintColor: Colors.textDim,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarIcon: () => null }} />
    </Tabs>
  );
}
