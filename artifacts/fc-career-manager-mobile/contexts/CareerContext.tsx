import { createContext, useContext, useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

const ACTIVE_KEY = "fc_active_career_id";

export interface Career {
  id: string;
  coach: { name: string; nationality?: string; age?: number; photo?: string };
  clubId: number;
  clubName: string;
  clubLogo?: string;
  clubLeague?: string;
  clubCountry?: string;
  clubStadium?: string;
  clubPrimary?: string;
  clubSecondary?: string;
  season?: string;
  projeto?: string;
  competitions?: string[];
  currentSeasonId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CreateCareerData {
  coach: { name: string; nationality?: string; age?: number; photo?: string };
  clubId: number;
  clubName: string;
  clubLogo?: string;
  clubLeague?: string;
  clubCountry?: string;
  season?: string;
  projeto?: string;
  competitions?: string[];
}

interface CareerContextType {
  careers: Career[];
  activeCareer: Career | null;
  careersLoading: boolean;
  loadCareers: () => Promise<void>;
  selectCareer: (career: Career) => Promise<void>;
  clearActiveCareer: () => Promise<void>;
  createCareer: (data: CreateCareerData) => Promise<string>;
  deleteCareer: (id: string) => Promise<void>;
}

const CareerContext = createContext<CareerContextType>({
  careers: [],
  activeCareer: null,
  careersLoading: true,
  loadCareers: async () => {},
  selectCareer: async () => {},
  clearActiveCareer: async () => {},
  createCareer: async () => "",
  deleteCareer: async () => {},
});

export function CareerProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [careers, setCareers] = useState<Career[]>([]);
  const [activeCareer, setActiveCareer] = useState<Career | null>(null);
  const [careersLoading, setCareersLoading] = useState(true);

  const loadCareers = useCallback(async () => {
    if (!user) { setCareers([]); setActiveCareer(null); setCareersLoading(false); return; }
    setCareersLoading(true);
    try {
      const data = await apiFetch<Career[]>("/careers", { auth: true });
      setCareers(data);

      const storedId = await AsyncStorage.getItem(ACTIVE_KEY);
      const match = data.find((c) => c.id === storedId);
      if (match) {
        setActiveCareer(match);
      } else if (data.length === 1) {
        setActiveCareer(data[0]);
        await AsyncStorage.setItem(ACTIVE_KEY, data[0].id);
      } else {
        setActiveCareer(null);
      }
    } catch {
      setCareers([]);
      setActiveCareer(null);
    } finally {
      setCareersLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadCareers();
    } else {
      setCareers([]);
      setActiveCareer(null);
      setCareersLoading(false);
    }
  }, [user]);

  async function selectCareer(career: Career) {
    setActiveCareer(career);
    await AsyncStorage.setItem(ACTIVE_KEY, career.id);
  }

  async function clearActiveCareer() {
    setActiveCareer(null);
    await AsyncStorage.removeItem(ACTIVE_KEY);
  }

  async function createCareer(data: CreateCareerData): Promise<string> {
    const res = await apiFetch<{ id: string }>("/careers", {
      method: "POST",
      auth: true,
      body: JSON.stringify(data),
    });
    await loadCareers();
    return res.id;
  }

  async function deleteCareer(id: string) {
    await apiFetch(`/careers/${id}`, { method: "DELETE", auth: true });
    const next = careers.filter((c) => c.id !== id);
    setCareers(next);
    if (activeCareer?.id === id) {
      setActiveCareer(null);
      await AsyncStorage.removeItem(ACTIVE_KEY);
    }
  }

  return (
    <CareerContext.Provider
      value={{ careers, activeCareer, careersLoading, loadCareers, selectCareer, clearActiveCareer, createCareer, deleteCareer }}
    >
      {children}
    </CareerContext.Provider>
  );
}

export function useCareer() {
  return useContext(CareerContext);
}
