export type BuiltinFormationKey =
  | "4-3-3" | "4-3-3-cont" | "4-3-3-of" | "4-3-3-f9" | "4-3-3-def"
  | "4-4-2" | "4-4-2-seg"
  | "4-2-3-1" | "4-2-3-1-fech"
  | "4-1-2-1-2" | "4-1-2-1-2-fech"
  | "4-4-1-1" | "4-4-1-1-ma"
  | "4-5-1" | "4-5-1-at"
  | "4-2-2-2"
  | "4-2-4"
  | "4-1-4-1"
  | "4-1-3-2"
  | "3-4-1-2"
  | "3-4-2-1"
  | "3-4-3" | "3-4-3-los"
  | "3-1-4-2"
  | "3-5-2"
  | "3-5-1-1"
  | "5-2-1-2"
  | "5-2-2-1"
  | "5-3-2"
  | "5-4-1" | "5-4-1-los";

// Custom (user-authored) formations use a `custom:<id>` key and are resolved
// at runtime from the registry below. The broad FormationKey type therefore
// covers both the built-in union and any custom key.
export type CustomFormationKey = `custom:${string}`;
export type FormationKey = BuiltinFormationKey | CustomFormationKey;

export interface FormationGroups {
  def: number;
  mid: number;
  ata: number;
}

interface RegisteredCustomFormation {
  positions: [number, number][];
  label: string;
  groups: FormationGroups;
}

// In-memory registry populated from per-career storage (see customFormations.ts).
// Kept here so the pure getFormation* helpers can resolve custom keys without a
// circular runtime import.
const CUSTOM_REGISTRY = new Map<string, RegisteredCustomFormation>();

export function registerCustomFormation(
  key: string,
  positions: [number, number][],
  label: string,
  groups: FormationGroups,
): void {
  CUSTOM_REGISTRY.set(key, { positions, label, groups });
}

export function unregisterCustomFormation(key: string): void {
  CUSTOM_REGISTRY.delete(key);
}

export function clearCustomFormationRegistry(): void {
  CUSTOM_REGISTRY.clear();
}

export function isCustomFormationKey(key: string): key is CustomFormationKey {
  return key.startsWith("custom:");
}

export interface FormationDef {
  key: FormationKey;
  label: string;
  positions: [number, number][];
}

const P4_DEF: [number, number][] = [[40, 330], [115, 330], [205, 330], [280, 330]];
const P3_DEF: [number, number][] = [[80, 330], [160, 330], [240, 330]];
const P5_DEF: [number, number][] = [[20, 330], [83, 330], [160, 330], [237, 330], [300, 330]];

const GK: [number, number] = [160, 400];

function pos(gk: [number, number], ...rows: [number, number][][]): [number, number][] {
  return [gk, ...rows.flat()];
}

function row(y: number, ...xs: number[]): [number, number][] {
  return xs.map((x) => [x, y] as [number, number]);
}

const FORMATION_POSITIONS: Record<BuiltinFormationKey, [number, number][]> = {
  "4-3-3":       pos(GK, P4_DEF, row(218, 70, 160, 250),              row(100, 65, 160, 255)),
  "4-3-3-cont":  pos(GK, P4_DEF, row(218, 70, 160, 250),              row(100, 65, 160, 255)),
  "4-3-3-of":    pos(GK, P4_DEF, row(218, 70, 160, 250),              row(100, 65, 160, 255)),
  "4-3-3-f9":    pos(GK, P4_DEF, row(218, 70, 160, 250),              row(100, 65, 160, 255)),
  "4-3-3-def":   pos(GK, P4_DEF, row(218, 70, 160, 250),              row(100, 65, 160, 255)),

  "4-4-2":       pos(GK, P4_DEF, row(218, 40, 115, 205, 280),         row(100, 110, 210)),
  "4-4-2-seg":   pos(GK, P4_DEF, row(218, 40, 115, 205, 280),         row(100, 110, 210)),

  "4-2-3-1":     pos(GK, P4_DEF, row(265, 110, 210),                  row(182, 65, 160, 255),  row(95, 160)),
  "4-2-3-1-fech":pos(GK, P4_DEF, row(265, 110, 210),                  row(182, 65, 160, 255),  row(95, 160)),

  "4-1-2-1-2":   pos(GK, P4_DEF, row(268, 160),                       row(198, 100, 220), row(130, 160), row(65, 100, 220)),
  "4-1-2-1-2-fech": pos(GK, P4_DEF, row(268, 160),                    row(198, 100, 220), row(130, 160), row(65, 100, 220)),

  "4-4-1-1":     pos(GK, P4_DEF, row(228, 40, 115, 205, 280),         row(148, 160), row(78, 160)),
  "4-4-1-1-ma":  pos(GK, P4_DEF, row(228, 40, 115, 205, 280),         row(148, 160), row(78, 160)),

  "4-5-1":       pos(GK, P4_DEF, row(218, 25, 88, 160, 232, 295),     row(95, 160)),
  "4-5-1-at":    pos(GK, P4_DEF, row(218, 25, 88, 160, 232, 295),     row(95, 160)),

  "4-2-2-2":     pos(GK, P4_DEF, row(258, 110, 210),                  row(175, 90, 230),       row(90, 110, 210)),
  "4-2-4":       pos(GK, P4_DEF, row(248, 110, 210),                  row(115, 35, 120, 200, 285)),

  "4-1-4-1":     pos(GK, P4_DEF, row(268, 160),                       row(198, 40, 120, 200, 280), row(95, 160)),
  "4-1-3-2":     pos(GK, P4_DEF, row(268, 160),                       row(188, 75, 160, 245),      row(95, 110, 210)),

  "3-4-1-2":     pos(GK, P3_DEF, row(252, 40, 118, 202, 280),         row(168, 160), row(90, 105, 215)),
  "3-4-2-1":     pos(GK, P3_DEF, row(252, 40, 118, 202, 280),         row(165, 105, 215), row(85, 160)),
  "3-4-3":       pos(GK, P3_DEF, row(248, 40, 118, 202, 280),         row(125, 65, 160, 255)),
  "3-4-3-los":   pos(GK, P3_DEF, row(258, 160),                       row(195, 88, 232), row(132, 160), row(65, 65, 160, 255)),

  "3-1-4-2":     pos(GK, P3_DEF, row(268, 160),                       row(198, 40, 118, 202, 280), row(95, 110, 210)),
  "3-5-2":       pos(GK, P3_DEF, row(228, 25, 88, 160, 232, 295),     row(95, 110, 210)),
  "3-5-1-1":     pos(GK, P3_DEF, row(228, 25, 88, 160, 232, 295),     row(148, 160), row(78, 160)),

  "5-2-1-2":     pos(GK, P5_DEF, row(258, 110, 210),                  row(188, 160), row(100, 110, 210)),
  "5-2-2-1":     pos(GK, P5_DEF, row(258, 110, 210),                  row(170, 105, 215), row(88, 160)),
  "5-3-2":       pos(GK, P5_DEF, row(232, 75, 160, 245),              row(100, 110, 210)),
  "5-4-1":       pos(GK, P5_DEF, row(228, 40, 115, 205, 280),         row(95, 160)),
  "5-4-1-los":   pos(GK, P5_DEF, row(268, 160),                       row(198, 88, 232), row(132, 160), row(72, 160)),
};

export interface FormationGroup {
  label: string;
  formations: FormationDef[];
}

const LABELS: Record<BuiltinFormationKey, string> = {
  "4-3-3": "4-3-3 Padrão",
  "4-3-3-cont": "4-3-3 Contenção",
  "4-3-3-of": "4-3-3 Ofensivo",
  "4-3-3-f9": "4-3-3 Falso 9",
  "4-3-3-def": "4-3-3 Defensivo",
  "4-4-2": "4-4-2 Padrão",
  "4-4-2-seg": "4-4-2 Segurar",
  "4-2-3-1": "4-2-3-1 Aberto",
  "4-2-3-1-fech": "4-2-3-1 Fechado",
  "4-1-2-1-2": "4-1-2-1-2 Aberto",
  "4-1-2-1-2-fech": "4-1-2-1-2 Fechado",
  "4-4-1-1": "4-4-1-1 Padrão",
  "4-4-1-1-ma": "4-4-1-1 Meia-atacante",
  "4-5-1": "4-5-1 Padrão",
  "4-5-1-at": "4-5-1 Ataque",
  "4-2-2-2": "4-2-2-2",
  "4-2-4": "4-2-4",
  "4-1-4-1": "4-1-4-1",
  "4-1-3-2": "4-1-3-2",
  "3-4-1-2": "3-4-1-2",
  "3-4-2-1": "3-4-2-1",
  "3-4-3": "3-4-3 Padrão",
  "3-4-3-los": "3-4-3 Losango",
  "3-1-4-2": "3-1-4-2",
  "3-5-2": "3-5-2",
  "3-5-1-1": "3-5-1-1",
  "5-2-1-2": "5-2-1-2",
  "5-2-2-1": "5-2-2-1",
  "5-3-2": "5-3-2",
  "5-4-1": "5-4-1 Padrão",
  "5-4-1-los": "5-4-1 Losango",
};

const LABELS_EN: Record<BuiltinFormationKey, string> = {
  "4-3-3": "4-3-3 Standard",
  "4-3-3-cont": "4-3-3 Containment",
  "4-3-3-of": "4-3-3 Attacking",
  "4-3-3-f9": "4-3-3 False 9",
  "4-3-3-def": "4-3-3 Defensive",
  "4-4-2": "4-4-2 Standard",
  "4-4-2-seg": "4-4-2 Hold",
  "4-2-3-1": "4-2-3-1 Wide",
  "4-2-3-1-fech": "4-2-3-1 Narrow",
  "4-1-2-1-2": "4-1-2-1-2 Wide",
  "4-1-2-1-2-fech": "4-1-2-1-2 Narrow",
  "4-4-1-1": "4-4-1-1 Standard",
  "4-4-1-1-ma": "4-4-1-1 Attacking Mid",
  "4-5-1": "4-5-1 Standard",
  "4-5-1-at": "4-5-1 Attacking",
  "4-2-2-2": "4-2-2-2",
  "4-2-4": "4-2-4",
  "4-1-4-1": "4-1-4-1",
  "4-1-3-2": "4-1-3-2",
  "3-4-1-2": "3-4-1-2",
  "3-4-2-1": "3-4-2-1",
  "3-4-3": "3-4-3 Standard",
  "3-4-3-los": "3-4-3 Diamond",
  "3-1-4-2": "3-1-4-2",
  "3-5-2": "3-5-2",
  "3-5-1-1": "3-5-1-1",
  "5-2-1-2": "5-2-1-2",
  "5-2-2-1": "5-2-2-1",
  "5-3-2": "5-3-2",
  "5-4-1": "5-4-1 Standard",
  "5-4-1-los": "5-4-1 Diamond",
};

const LABELS_DE: Record<BuiltinFormationKey, string> = {
  "4-3-3": "4-3-3 Standard",
  "4-3-3-cont": "4-3-3 Kontrollierend",
  "4-3-3-of": "4-3-3 Offensiv",
  "4-3-3-f9": "4-3-3 Falsche 9",
  "4-3-3-def": "4-3-3 Defensiv",
  "4-4-2": "4-4-2 Standard",
  "4-4-2-seg": "4-4-2 Halten",
  "4-2-3-1": "4-2-3-1 Breit",
  "4-2-3-1-fech": "4-2-3-1 Eng",
  "4-1-2-1-2": "4-1-2-1-2 Breit",
  "4-1-2-1-2-fech": "4-1-2-1-2 Eng",
  "4-4-1-1": "4-4-1-1 Standard",
  "4-4-1-1-ma": "4-4-1-1 Off. Mittelfeld",
  "4-5-1": "4-5-1 Standard",
  "4-5-1-at": "4-5-1 Angriff",
  "4-2-2-2": "4-2-2-2",
  "4-2-4": "4-2-4",
  "4-1-4-1": "4-1-4-1",
  "4-1-3-2": "4-1-3-2",
  "3-4-1-2": "3-4-1-2",
  "3-4-2-1": "3-4-2-1",
  "3-4-3": "3-4-3 Standard",
  "3-4-3-los": "3-4-3 Raute",
  "3-1-4-2": "3-1-4-2",
  "3-5-2": "3-5-2",
  "3-5-1-1": "3-5-1-1",
  "5-2-1-2": "5-2-1-2",
  "5-2-2-1": "5-2-2-1",
  "5-3-2": "5-3-2",
  "5-4-1": "5-4-1 Standard",
  "5-4-1-los": "5-4-1 Raute",
};

const LABELS_ES: Record<BuiltinFormationKey, string> = {
  "4-3-3": "4-3-3 Estándar",
  "4-3-3-cont": "4-3-3 Contención",
  "4-3-3-of": "4-3-3 Ofensivo",
  "4-3-3-f9": "4-3-3 Falso 9",
  "4-3-3-def": "4-3-3 Defensivo",
  "4-4-2": "4-4-2 Estándar",
  "4-4-2-seg": "4-4-2 Defensivo",
  "4-2-3-1": "4-2-3-1 Abierto",
  "4-2-3-1-fech": "4-2-3-1 Cerrado",
  "4-1-2-1-2": "4-1-2-1-2 Abierto",
  "4-1-2-1-2-fech": "4-1-2-1-2 Cerrado",
  "4-4-1-1": "4-4-1-1 Estándar",
  "4-4-1-1-ma": "4-4-1-1 Mediapunta",
  "4-5-1": "4-5-1 Estándar",
  "4-5-1-at": "4-5-1 Ataque",
  "4-2-2-2": "4-2-2-2",
  "4-2-4": "4-2-4",
  "4-1-4-1": "4-1-4-1",
  "4-1-3-2": "4-1-3-2",
  "3-4-1-2": "3-4-1-2",
  "3-4-2-1": "3-4-2-1",
  "3-4-3": "3-4-3 Estándar",
  "3-4-3-los": "3-4-3 Rombo",
  "3-1-4-2": "3-1-4-2",
  "3-5-2": "3-5-2",
  "3-5-1-1": "3-5-1-1",
  "5-2-1-2": "5-2-1-2",
  "5-2-2-1": "5-2-2-1",
  "5-3-2": "5-3-2",
  "5-4-1": "5-4-1 Estándar",
  "5-4-1-los": "5-4-1 Rombo",
};

const GROUP_LABELS: Record<string, Record<string, string>> = {
  "4 Defensores": { pt: "4 Defensores", en: "4 Defenders", de: "4 Verteidiger", es: "4 Defensores" },
  "3 Defensores": { pt: "3 Defensores", en: "3 Defenders", de: "3 Verteidiger", es: "3 Defensores" },
  "5 Defensores": { pt: "5 Defensores", en: "5 Defenders", de: "5 Verteidiger", es: "5 Defensores" },
};

function labelsForLang(lang: string): Record<BuiltinFormationKey, string> {
  if (lang === "en") return LABELS_EN;
  if (lang === "de") return LABELS_DE;
  if (lang === "es") return LABELS_ES;
  return LABELS;
}

export function getFormationGroupsByLang(lang: string): FormationGroup[] {
  const lbls = labelsForLang(lang);
  return [
    {
      label: GROUP_LABELS["4 Defensores"][lang] ?? "4 Defensores",
      formations: (
        ["4-3-3","4-3-3-cont","4-3-3-of","4-3-3-f9","4-3-3-def",
         "4-4-2","4-4-2-seg",
         "4-2-3-1","4-2-3-1-fech",
         "4-1-2-1-2","4-1-2-1-2-fech",
         "4-4-1-1","4-4-1-1-ma",
         "4-5-1","4-5-1-at",
         "4-2-2-2","4-2-4","4-1-4-1","4-1-3-2"] as BuiltinFormationKey[]
      ).map((k) => ({ key: k, label: lbls[k], positions: FORMATION_POSITIONS[k] })),
    },
    {
      label: GROUP_LABELS["3 Defensores"][lang] ?? "3 Defensores",
      formations: (
        ["3-4-1-2","3-4-2-1","3-4-3","3-4-3-los","3-1-4-2","3-5-2","3-5-1-1"] as BuiltinFormationKey[]
      ).map((k) => ({ key: k, label: lbls[k], positions: FORMATION_POSITIONS[k] })),
    },
    {
      label: GROUP_LABELS["5 Defensores"][lang] ?? "5 Defensores",
      formations: (
        ["5-2-1-2","5-2-2-1","5-3-2","5-4-1","5-4-1-los"] as BuiltinFormationKey[]
      ).map((k) => ({ key: k, label: lbls[k], positions: FORMATION_POSITIONS[k] })),
    },
  ];
}

export const FORMATION_GROUPS: FormationGroup[] = [
  {
    label: "4 Defensores",
    formations: (
      ["4-3-3","4-3-3-cont","4-3-3-of","4-3-3-f9","4-3-3-def",
       "4-4-2","4-4-2-seg",
       "4-2-3-1","4-2-3-1-fech",
       "4-1-2-1-2","4-1-2-1-2-fech",
       "4-4-1-1","4-4-1-1-ma",
       "4-5-1","4-5-1-at",
       "4-2-2-2","4-2-4","4-1-4-1","4-1-3-2"] as BuiltinFormationKey[]
    ).map((k) => ({ key: k, label: LABELS[k], positions: FORMATION_POSITIONS[k] })),
  },
  {
    label: "3 Defensores",
    formations: (
      ["3-4-1-2","3-4-2-1","3-4-3","3-4-3-los","3-1-4-2","3-5-2","3-5-1-1"] as BuiltinFormationKey[]
    ).map((k) => ({ key: k, label: LABELS[k], positions: FORMATION_POSITIONS[k] })),
  },
  {
    label: "5 Defensores",
    formations: (
      ["5-2-1-2","5-2-2-1","5-3-2","5-4-1","5-4-1-los"] as BuiltinFormationKey[]
    ).map((k) => ({ key: k, label: LABELS[k], positions: FORMATION_POSITIONS[k] })),
  },
];

export function getFormationPositions(key: FormationKey): [number, number][] {
  if (isCustomFormationKey(key)) {
    const cf = CUSTOM_REGISTRY.get(key);
    return cf ? cf.positions : FORMATION_POSITIONS[DEFAULT_FORMATION];
  }
  return FORMATION_POSITIONS[key];
}

export function getFormationLabel(key: FormationKey, lang?: string): string {
  if (isCustomFormationKey(key)) {
    return CUSTOM_REGISTRY.get(key)?.label ?? (lang === "en" ? "Custom" : lang === "de" ? "Benutzerdefiniert" : lang === "es" ? "Personalizada" : "Personalizada");
  }
  return labelsForLang(lang ?? "pt")[key];
}

export const DEFAULT_FORMATION: BuiltinFormationKey = "4-3-3";

export function isFormationKey(value: string): value is FormationKey {
  if (isCustomFormationKey(value)) return CUSTOM_REGISTRY.has(value);
  return value in FORMATION_POSITIONS;
}

export function getFormationGroups(key: FormationKey): FormationGroups {
  if (isCustomFormationKey(key)) {
    return CUSTOM_REGISTRY.get(key)?.groups ?? { def: 4, mid: 3, ata: 3 };
  }
  const nums = key.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length < 2) return { def: 4, mid: 3, ata: 3 };
  const def = nums[0];
  const ata = nums[nums.length - 1];
  const mid = nums.slice(1, -1).reduce((a, b) => a + b, 0);
  return { def, mid, ata };
}
