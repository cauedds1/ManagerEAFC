import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { router } from "expo-router";
import { apiFetch } from "@/lib/api";
import { saveToken, saveUser, clearAuth, getToken, getUser, type StoredUser } from "@/lib/storage";

interface AuthContextValue {
  user: StoredUser | null;
  authLoading: boolean;
  login: (token: string, user: StoredUser) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: StoredUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    async function init() {
      try {
        const token = await getToken();
        if (!token) { setAuthLoading(false); return; }

        const cached = await getUser();
        if (cached) setUser(cached);

        const { user: fresh } = await apiFetch<{ user?: StoredUser }>("/auth/me", { auth: true });
        if (fresh) {
          setUser(fresh);
          await saveUser(fresh);
        } else {
          await clearAuth();
          setUser(null);
        }
      } catch {
        await clearAuth();
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    }
    init();
  }, []);

  async function login(token: string, u: StoredUser) {
    await saveToken(token);
    await saveUser(u);
    setUser(u);
    router.replace("/(tabs)");
  }

  async function logout() {
    await clearAuth();
    setUser(null);
    router.replace("/(auth)/login");
  }

  return (
    <AuthContext.Provider value={{ user, authLoading, login, logout, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
