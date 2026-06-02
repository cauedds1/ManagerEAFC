import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "@/contexts/AuthContext";
import { useCareer } from "@/contexts/CareerContext";
import { Colors } from "@/lib/theme";

export default function Index() {
  const { user, authLoading } = useAuth();
  const { activeCareer, careersLoading } = useCareer();

  if (authLoading || (user && careersLoading)) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.bg }}>
        <ActivityIndicator color={Colors.green} size="large" />
      </View>
    );
  }

  if (!user) return <Redirect href="/(auth)/login" />;
  if (activeCareer) return <Redirect href="/(tabs)" />;
  return <Redirect href="/career-select" />;
}
