import {
  registerCustomFormation,
  unregisterCustomFormation,
  getFormationGroups,
  type FormationKey,
  type FormationGroups,
} from "./formations";
import { putCareerData } from "@/lib/apiStorage";
import { sessionGet, sessionSet } from "@/lib/sessionStore";

const PREFIX = "fc-career-manager-custom-formations-";

export interface CustomFormation {
  id: string;
  name: string;
  /** 11 positions in pitch viewBox coordinates (320 x 440), slot order GK first. */
  positions: [number, number][];
  /** Sector counts inherited from the base formation, used by pickBestEleven. */
  groups: FormationGroups;
  /** The built-in formation this was derived from (for reference). */
  base: FormationKey;
  createdAt: number;
}

function storageKey(careerId: string): string {
  return PREFIX + careerId;
}

export function customFormationKey(id: string): FormationKey {
  return `custom:${id}` as FormationKey;
}

function register(cf: CustomFormation): void {
  registerCustomFormation(customFormationKey(cf.id), cf.positions, cf.name, cf.groups);
}

export function getCustomFormations(careerId: string): CustomFormation[] {
  return sessionGet<CustomFormation[]>(storageKey(careerId)) ?? [];
}

/** Load all stored custom formations for a career into the formation registry. */
export function syncCustomFormations(careerId: string): CustomFormation[] {
  const list = getCustomFormations(careerId);
  for (const cf of list) register(cf);
  return list;
}

/** Hydrate from a DB payload (used by dbSync). */
export function hydrateCustomFormations(careerId: string, value: unknown): void {
  if (!Array.isArray(value)) return;
  const list = value as CustomFormation[];
  sessionSet(storageKey(careerId), list);
  for (const cf of list) register(cf);
}

function persist(careerId: string, list: CustomFormation[]): void {
  sessionSet(storageKey(careerId), list);
  void putCareerData(careerId, "customFormations", list);
}

export function saveCustomFormation(
  careerId: string,
  input: { id?: string; name: string; positions: [number, number][]; base: FormationKey; groups?: FormationGroups },
): CustomFormation {
  const list = getCustomFormations(careerId);
  const id = input.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const cf: CustomFormation = {
    id,
    name: input.name.trim() || "Personalizada",
    positions: input.positions,
    groups: input.groups ?? getFormationGroups(input.base),
    base: input.base,
    createdAt: Date.now(),
  };
  const idx = list.findIndex((f) => f.id === id);
  const next = idx >= 0 ? list.map((f) => (f.id === id ? cf : f)) : [...list, cf];
  persist(careerId, next);
  register(cf);
  return cf;
}

export function deleteCustomFormation(careerId: string, id: string): void {
  const list = getCustomFormations(careerId).filter((f) => f.id !== id);
  persist(careerId, list);
  unregisterCustomFormation(customFormationKey(id));
}
