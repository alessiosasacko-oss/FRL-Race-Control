import { z } from "zod";
import {
  DriverLineupStatus,
  RaceStatus,
  countryCodeSchema,
  hexColorSchema,
  raceStatusSchema,
} from "@/domain";
import { assetReferenceSchema } from "@/lib/design/theme";

const optionalId = z.preprocess(
  (value) => (value === "" || value === null ? null : value),
  z.coerce.number().int().positive().nullable(),
);

const checkbox = z.preprocess(
  (value) => value === "on" || value === "true" || value === true,
  z.boolean(),
);

const name = z.string().trim().min(2).max(160);
const entityId = z.coerce.number().int().positive();

export const leagueUpdateSchema = z.object({
  name,
  description: z
    .preprocess(
      (value) => (value === "" || value === null ? null : value),
      z.string().trim().max(5000).nullable(),
    ),
  active: checkbox,
  raceWeekday: z.coerce.number().int().min(1).max(7),
  raceStartTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .refine((value) => {
      const [hour, minute] = value.split(":").map(Number);
      return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
    }, "Ungültige Startzeit."),
  raceTimezone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((timezone) => {
      try {
        new Intl.DateTimeFormat("de-DE", {
          timeZone: timezone,
        }).format();
        return true;
      } catch {
        return false;
      }
    }, "Ungültige IANA-Zeitzone."),
  displayOrder: z.coerce.number().int().min(0).max(999),
  updateFutureSchedules: checkbox,
  confirmFutureScheduleUpdate: checkbox,
});

export const seasonSchema = z
  .object({
    name,
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    active: checkbox,
    isCurrent: checkbox,
  })
  .refine((season) => season.endsOn >= season.startsOn, {
    message: "Das Saisonende darf nicht vor dem Start liegen.",
    path: ["endsOn"],
  })
  .refine((season) => !season.isCurrent || season.active, {
    message: "Die globale aktuelle Saison muss aktiv sein.",
    path: ["isCurrent"],
  });

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((timezone) => {
    try {
      new Intl.DateTimeFormat("de-DE", { timeZone: timezone }).format();
      return true;
    } catch {
      return false;
    }
  }, "Ungültige IANA-Zeitzone.");

export const raceSchema = z
  .object({
    seasonId: entityId,
    trackId: optionalId,
    name,
    circuit: z.preprocess(
      (value) => (value === "" || value === null ? null : value),
      name.nullable(),
    ),
    countryCode: z.preprocess(
      (value) => (value === "" || value === null ? null : value),
      countryCodeSchema.nullable(),
    ),
    round: z.coerce.number().int().positive().max(999),
    weekendDate: z.iso.date(),
    status: raceStatusSchema.default(RaceStatus.Scheduled),
    sprint: checkbox,
    doublePoints: checkbox,
    mystery: checkbox,
    desktopHeroAsset: z.preprocess((value) => value ?? "", assetReferenceSchema),
    mobileHeroAsset: z.preprocess((value) => value ?? "", assetReferenceSchema),
    heroAltText: z.preprocess(
      (value) => value === "" || value === undefined ? null : value,
      z.string().trim().max(300).nullable(),
    ),
  })
  .superRefine((race, context) => {
    if (!race.mystery && !race.circuit) {
      context.addIssue({
        code: "custom",
        path: ["circuit"],
        message: "Bitte eine Strecke angeben.",
      });
    }
    if (!race.mystery && !race.countryCode) {
      context.addIssue({
        code: "custom",
        path: ["countryCode"],
        message: "Bitte einen Ländercode angeben.",
      });
    }
  });

export const driverSchema = z.object({
  name,
  number: z.coerce.number().int().min(1).max(999),
  countryCode: countryCodeSchema,
  userId: optionalId,
  seasonId: optionalId,
  leagueId: optionalId,
  organizationId: optionalId,
  lineupStatus: z.enum(DriverLineupStatus),
  active: checkbox,
}).superRefine((driver, context) => {
  if ((driver.seasonId === null) !== (driver.leagueId === null)) {
    context.addIssue({
      code: "custom",
      path: [driver.seasonId === null ? "leagueId" : "seasonId"],
      message: "Saison und Liga müssen gemeinsam gewählt werden.",
    });
  }
  if (driver.seasonId === null && driver.organizationId !== null) {
    context.addIssue({
      code: "custom",
      path: ["organizationId"],
      message: "Eine Teamzuordnung benötigt Saison und Liga.",
    });
  }
});

export const teamSchema = z.object({
  name,
  shortName: z
    .string()
    .trim()
    .min(2)
    .max(12)
    .transform((value) => value.toUpperCase()),
  color: hexColorSchema,
  leagueId: entityId,
  seasonId: entityId,
  organizationId: entityId,
  principalUserId: optionalId,
  driverIds: z.array(entityId).max(20),
});

export const teamArchiveSchema = z.object({
  confirmed: z.literal("on"),
  detachActiveDrivers: checkbox,
});

export const teamRestoreSchema = z.object({
  confirmed: z.literal("on"),
});

export const teamDeleteSchema = z.object({
  confirmationName: z.string().trim().min(1).max(160),
});

export const teamOrganizationSchema = z
  .object({
    name,
    shortName: z
      .string()
      .trim()
      .min(2)
      .max(12)
      .transform((value) => value.toUpperCase()),
    color: hexColorSchema,
    secondaryColor: z.preprocess(
      (value) => (value === "" || value === null ? null : value),
      hexColorSchema.nullable(),
    ),
    contrastColor: z.preprocess(
      (value) => (value === "" || value === null ? null : value),
      hexColorSchema.nullable(),
    ),
    active: checkbox,
    principalUserId: optionalId,
    coPrincipalUserId: optionalId,
    /** Discord team role; undefined = field not on the form = leave unchanged. */
    discordRoleId: z.preprocess(
      (value) => (value === undefined ? undefined : value === "" || value === null ? null : String(value).trim()),
      z.string().regex(/^\d{17,20}$/, "Ungültige Discord-Rollen-ID.").nullable().optional(),
    ),
  })
  .refine((value) => !value.coPrincipalUserId || value.coPrincipalUserId !== value.principalUserId, {
    path: ["coPrincipalUserId"],
    message: "Teamchef und Co-Teamchef müssen verschiedene Personen sein.",
  });

const firstValue = (value: unknown) =>
  Array.isArray(value) ? value[0] : value;

export const listQuerySchema = z.object({
  q: z
    .preprocess(firstValue, z.string().trim().max(100).optional())
    .catch("")
    .transform((value) => value ?? ""),
  leagueId: z
    .preprocess(
      firstValue,
      z.preprocess(
        (value) => (value === "" || value === undefined ? undefined : value),
        entityId.optional(),
      ),
    )
    .catch(undefined),
  seasonId: z
    .preprocess(
      firstValue,
      z.preprocess(
        (value) => (value === "" || value === undefined ? undefined : value),
        entityId.optional(),
      ),
    )
    .catch(undefined),
  status: z
    .preprocess(firstValue, raceStatusSchema.optional())
    .catch(undefined),
  active: z
    .preprocess(firstValue, z.enum(["all", "active", "inactive"]))
    .catch("all"),
});

export const entityIdSchema = entityId;
