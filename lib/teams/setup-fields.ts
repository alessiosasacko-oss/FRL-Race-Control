/**
 * Fixed setup fields of the team setup library (F1 game structure).
 * Values are stored as short strings, so "-3.00", "52 %" or "Overtake R3/R7"
 * are all valid. A setup may use any subset, or none at all (notes only).
 */
export type SetupField = {
  key: string;
  label: string;
  hint?: string;
  /** Free text instead of a short value (e.g. ERS plan). */
  long?: boolean;
};

export type SetupFieldGroup = {
  key: string;
  label: string;
  fields: readonly SetupField[];
};

export const setupFieldGroups: readonly SetupFieldGroup[] = [
  {
    key: "aero",
    label: "Aerodynamik",
    fields: [
      { key: "frontWing", label: "Frontflügel", hint: "0–50" },
      { key: "rearWing", label: "Heckflügel", hint: "0–50" },
    ],
  },
  {
    key: "transmission",
    label: "Getriebe",
    fields: [
      { key: "diffOnThrottle", label: "Differential mit Gas", hint: "%" },
      { key: "diffOffThrottle", label: "Differential ohne Gas", hint: "%" },
      { key: "engineBraking", label: "Motorbremse", hint: "%" },
    ],
  },
  {
    key: "geometry",
    label: "Fahrwerksgeometrie",
    fields: [
      { key: "camberFront", label: "Sturz vorne", hint: "z. B. -3.50" },
      { key: "camberRear", label: "Sturz hinten", hint: "z. B. -2.00" },
      { key: "toeFront", label: "Spur vorne", hint: "z. B. 0.05" },
      { key: "toeRear", label: "Spur hinten", hint: "z. B. 0.20" },
    ],
  },
  {
    key: "suspension",
    label: "Fahrwerk",
    fields: [
      { key: "suspensionFront", label: "Federung vorne", hint: "1–41" },
      { key: "suspensionRear", label: "Federung hinten", hint: "1–41" },
      { key: "antiRollFront", label: "Stabilisator vorne", hint: "1–21" },
      { key: "antiRollRear", label: "Stabilisator hinten", hint: "1–21" },
      { key: "rideHeightFront", label: "Fahrhöhe vorne" },
      { key: "rideHeightRear", label: "Fahrhöhe hinten" },
    ],
  },
  {
    key: "brakes",
    label: "Bremsen",
    fields: [
      { key: "brakePressure", label: "Bremsdruck", hint: "%" },
      { key: "brakeBias", label: "Bremsbalance", hint: "% vorne" },
    ],
  },
  {
    key: "tyres",
    label: "Reifen",
    fields: [
      { key: "tyreFrontLeft", label: "Druck vorne links", hint: "psi" },
      { key: "tyreFrontRight", label: "Druck vorne rechts", hint: "psi" },
      { key: "tyreRearLeft", label: "Druck hinten links", hint: "psi" },
      { key: "tyreRearRight", label: "Druck hinten rechts", hint: "psi" },
      { key: "tyreStrategy", label: "Reifenstrategie", hint: "z. B. M → H, Stopp R18", long: true },
    ],
  },
  {
    key: "ers",
    label: "Batterie / ERS & Sprit",
    fields: [
      { key: "ersMode", label: "ERS-Modus", hint: "z. B. Medium / Overtake" },
      { key: "ersPlan", label: "ERS-Plan pro Runde", hint: "Wo deployen, wo laden", long: true },
      { key: "fuelLoad", label: "Sprit", hint: "kg oder Runden" },
      { key: "fuelPlan", label: "Sprit-Plan", hint: "Lean/Rich-Phasen", long: true },
    ],
  },
] as const;

export const setupFieldKeys: ReadonlySet<string> = new Set(
  setupFieldGroups.flatMap((group) => group.fields.map((field) => field.key)),
);

export const longSetupFieldKeys: ReadonlySet<string> = new Set(
  setupFieldGroups.flatMap((group) =>
    group.fields.filter((field) => field.long).map((field) => field.key),
  ),
);

export const setupSessionTypes = ["RACE", "QUALIFYING", "ALL"] as const;
export type SetupSessionType = (typeof setupSessionTypes)[number];
export const setupSessionLabels: Record<SetupSessionType, string> = {
  RACE: "Rennen",
  QUALIFYING: "Qualifying",
  ALL: "Quali & Rennen",
};

export const setupConditions = ["DRY", "WET", "MIXED"] as const;
export type SetupCondition = (typeof setupConditions)[number];
export const setupConditionLabels: Record<SetupCondition, string> = {
  DRY: "Trocken",
  WET: "Nass",
  MIXED: "Wechselhaft",
};

export const videoLabelSuggestions = ["Hotlap", "ERS-Plan", "Onboard", "Boxenstopp", "Startprozedur"] as const;
