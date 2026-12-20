"use client";

import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  QualifyingFormat,
  ResultGapMode,
  ResultPenaltySource,
  ResultPublicationStatus,
  ResultSession,
  ResultStatus,
  resultGapModeLabels,
  qualifyingFormatLabels,
  resultSessionLabels,
  resultStatusLabels,
} from "@/domain";
import CountryFlag from "@/components/ui/CountryFlag";
import TeamLogo from "@/components/teams/TeamLogo";
import { deleteResultsAction } from "@/lib/championship/actions";
import { saveResultsWithFinanceAction } from "@/lib/finance/result-actions";
import {
  isPopulatedResultRow,
  moveResultRow,
  orderRegisteredResultDrivers,
  removeResultRow,
  restoreResultRow,
  withDefaultResultRows,
} from "@/lib/championship/result-editor";
import {
  calculateFinalClassification,
  fastestLapKeys,
  formatTiming,
  matchesDriverSearch,
  normalizeGaps,
  parseFastestLapInput,
  parseGapInput,
} from "@/lib/championship/result-engine";
import {
  resultPublishSummary,
  resultWorkspaceStorageKey,
  unsavedResultWarning,
} from "@/lib/championship/result-workspace";
import {
  hasAdvancedQualifyingData,
  qualifyingFormatRecommendation,
} from "@/lib/championship/qualifying";
import { applyGridPenalties, GRID_PENALTY_OPTIONS, MAX_GRID_PENALTY } from "@/lib/championship/grid-penalty";
import type { SessionIdentityChange } from "@/lib/championship/session-identity";
import {
  calculateResultPoints,
  scoringPositionKey,
} from "@/lib/championship/scoring";
import {
  initialSportsActionState,
  type ResultAdminData,
} from "@/lib/championship/types";
import ActionMessage from "./ActionMessage";
import ResultsContextHeader from "./ResultsContextHeader";
import { driverSimilarity, screenshotGamertag } from "@/lib/championship/screenshot-format";
import DriverSearchCombobox from "./DriverSearchCombobox";

type ResultsEditorProps = {
  data: ResultAdminData;
  session: ResultSession;
  /** "Screenshots einlesen" – shown right below the league / session card */
  importPanel?: ReactNode;
  /** Qualifying / Sprint / Rennen switch, shown in the race header in place of the session tile. */
  sessionSwitch?: ReactNode;
};

type RowState = {
  key: string;
  driverId: string;
  driverQuery: string;
  representedTeamId: string;
  expectedDriverId: string;
  status: ResultStatus;
  gapInput: string;
  fastestLapInput: string;
  qualifyingTimeInput: string;
  qualifyingLaps: string;
  q1TimeInput: string;
  q1Laps: string;
  q2TimeInput: string;
  q2Laps: string;
  q3TimeInput: string;
  q3Laps: string;
  tireCompound: string;
  legacyFastestLap: boolean;
  startingPosition: string;
  lapsCompleted: string;
  polePosition: boolean;
  notes: string;
  substitute: boolean;
  manualOverride: boolean;
  manualPenaltySeconds: string;
  manualDisqualified: boolean;
  manualOverrideReason: string;
  licensePoints: string;
  /** Qualifying only: places back on the race grid. */
  gridPenalty: string;
};

type HistoricalPenaltySummary = {
  penaltyMilliseconds: number;
  disqualified: boolean;
};

type EditorViewport = "desktop" | "mobile" | null;
const desktopEditorQuery = "(min-width: 1024px)";
/** Zoom steps for the driver table: smaller shows more rows at once. */
const TABLE_ZOOMS = [0.6, 0.7, 0.8, 0.9, 1] as const;
const TABLE_ZOOM_KEY = "frl.results.tableZoom";
/** Free places after "Tabelle leeren": a full grid. */
const EMPTY_GRID_SIZE = 22;

function subscribeEditorViewport(onStoreChange: () => void): () => void {
  const media = window.matchMedia(desktopEditorQuery);
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function editorViewportSnapshot(): EditorViewport {
  return window.matchMedia(desktopEditorQuery).matches ? "desktop" : "mobile";
}

function serverEditorViewportSnapshot(): EditorViewport {
  return null;
}

const noHistoricalPenalty: HistoricalPenaltySummary = {
  penaltyMilliseconds: 0,
  disqualified: false,
};

function editorStatusLabel(session: ResultSession, status: ResultStatus): string {
  if (session !== ResultSession.Qualifying) return resultStatusLabels[status];
  if (status === ResultStatus.Finished) return "Klassifiziert";
  if (status === ResultStatus.Dnf) return "Keine Zeit";
  if (status === ResultStatus.Dns) return "Nicht gestartet";
  if (status === ResultStatus.Dsq) return "Disqualifiziert";
  return resultStatusLabels[status];
}

function displayGap(
  gapMode: ResultGapMode,
  result: {
    gapToWinnerMs: number | null;
    gapToPreviousMs: number | null;
    lapsBehind: number;
    position: number | null;
  },
): string {
  if (result.position === 1) return "Sieger";
  if (result.lapsBehind > 0) {
    return `+${result.lapsBehind} ${
      result.lapsBehind === 1 ? "Runde" : "Runden"
    }`;
  }
  return `+${formatTiming(
    gapMode === ResultGapMode.ToLeader
      ? result.gapToWinnerMs
      : result.gapToPreviousMs,
  )}`;
}

function emptyRow(position: number): RowState {
  return {
    key: `empty-${position}`,
    driverId: "",
    driverQuery: "",
    representedTeamId: "",
    expectedDriverId: "",
    status: ResultStatus.Finished,
    gapInput: position === 1 ? "Sieger" : "",
    fastestLapInput: "",
    qualifyingTimeInput: "",
    qualifyingLaps: "0",
    q1TimeInput: "",
    q1Laps: "0",
    q2TimeInput: "",
    q2Laps: "0",
    q3TimeInput: "",
    q3Laps: "0",
    tireCompound: "",
    legacyFastestLap: false,
    startingPosition: "",
    lapsCompleted: "0",
    polePosition: false,
    notes: "",
    substitute: false,
    manualOverride: false,
    manualPenaltySeconds: "0",
    manualDisqualified: false,
    manualOverrideReason: "",
    licensePoints: "0",
    gridPenalty: "0",
  };
}

function initialRows(
  data: ResultAdminData,
  session: ResultSession,
): RowState[] {
  const existing = data.selected?.sessions.find(
    (item) => item.session === session,
  );
  if (
    existing?.publicationStatus ===
      ResultPublicationStatus.Draft &&
    existing.draftPayload
  ) {
    return existing.draftPayload.results.map((result, index) => {
      const driver = result.driverId
        ? data.drivers.find(
            (candidate) => candidate.id === result.driverId,
          )
        : null;
      return {
        key: `draft-${index}-${result.driverId ?? "empty"}`,
        driverId: result.driverId ? String(result.driverId) : "",
        // Gamertags read from a screenshot that are no driver yet stay visible in the field.
        driverQuery: driver
          ? `${driver.name} · #${driver.number}`
          : result.guestName ?? screenshotGamertag(result.notes) ?? "",
        representedTeamId: result.representedTeamId
          ? String(result.representedTeamId)
          : "",
        expectedDriverId: result.expectedDriverId
          ? String(result.expectedDriverId)
          : "",
        status: result.status,
        gapInput: result.gapInput,
        fastestLapInput: result.fastestLapInput,
        qualifyingTimeInput: result.qualifyingTimeInput,
        qualifyingLaps: String(result.qualifyingLaps),
        q1TimeInput: result.q1TimeInput,
        q1Laps: String(result.q1Laps),
        q2TimeInput: result.q2TimeInput,
        q2Laps: String(result.q2Laps),
        q3TimeInput: result.q3TimeInput,
        q3Laps: String(result.q3Laps),
        tireCompound: result.tireCompound,
        legacyFastestLap: result.legacyFastestLap,
        startingPosition: result.startingPosition
          ? String(result.startingPosition)
          : "",
        lapsCompleted: String(result.lapsCompleted),
        polePosition: result.polePosition,
        notes: result.notes ?? "",
        substitute: result.substitute,
        manualOverride: result.manualOverride,
        manualPenaltySeconds: String(
          result.manualPenaltySeconds,
        ),
        manualDisqualified: result.manualDisqualified,
        manualOverrideReason:
          result.manualOverrideReason ?? "",
        licensePoints: String(result.licensePoints ?? 0),
        gridPenalty: String(result.gridPenalty ?? 0),
      };
    });
  }
  if (existing?.results.length) {
    return existing.results.map((result) => {
      const manual = result.penaltyApplications.find(
        (application) =>
          application.source === ResultPenaltySource.Manual &&
          application.active,
      );
      return {
        key: `result-${result.id}`,
        driverId: String(result.driverId),
        driverQuery: `${result.driver.name} · #${result.driver.number}`,
        representedTeamId: String(result.representedTeamId),
        expectedDriverId: result.expectedDriverId
          ? String(result.expectedDriverId)
          : "",
        status: result.baseStatus,
        gapInput: displayGap(existing.gapMode, result),
        fastestLapInput: formatTiming(result.fastestLapMs),
        qualifyingTimeInput: formatTiming(result.qualifyingTimeMs ?? result.fastestLapMs),
        qualifyingLaps: String(result.qualifyingLaps ?? result.lapsCompleted),
        q1TimeInput: formatTiming(result.q1TimeMs),
        q1Laps: String(result.q1Laps ?? 0),
        q2TimeInput: formatTiming(result.q2TimeMs),
        q2Laps: String(result.q2Laps ?? 0),
        q3TimeInput: formatTiming(result.q3TimeMs),
        q3Laps: String(result.q3Laps ?? 0),
        tireCompound: result.tireCompound ?? "",
        legacyFastestLap: result.fastestLap,
        startingPosition: result.startingPosition
          ? String(result.startingPosition)
          : "",
        lapsCompleted: String(result.lapsCompleted),
        polePosition: result.polePosition,
        notes: result.notes ?? "",
        substitute: result.substitute,
        manualOverride: Boolean(manual),
        manualPenaltySeconds: manual
          ? String(manual.penaltyMilliseconds / 1000)
          : "0",
        manualDisqualified: manual?.disqualified ?? false,
        manualOverrideReason: manual?.reason ?? "",
        licensePoints: String(result.licensePoints ?? 0),
        gridPenalty: String(result.gridPenalty ?? 0),
      };
    });
  }

  const startingGrid =
    session === ResultSession.Qualifying
      ? []
      : (data.selected?.sessions.find(
          (item) => item.session === ResultSession.Qualifying,
        )?.results ?? []);
  // Race grid = qualifying order with grid penalties applied.
  const gridPositionByDriver = applyGridPenalties(
    startingGrid.map((result, index) => ({
      driverId: result.driverId,
      position: result.finalPosition ?? result.position ?? index + 1,
      gridPenalty: result.gridPenalty,
    })),
  );
  const registered = orderRegisteredResultDrivers(
    data.drivers,
    startingGrid,
  );
  const registeredRows = registered.map((driver, index) => {
    const row = emptyRow(index + 1);
    const expectedDriver = driver.expectedDriverId
      ? data.drivers.find(
          (candidate) => candidate.id === driver.expectedDriverId,
        )
      : null;
    return {
      ...row,
      key: `driver-${driver.id}`,
      driverId: String(driver.id),
      driverQuery: `${driver.name} · #${driver.number}`,
      representedTeamId: String(
        driver.replacement
          ? expectedDriver?.teamId ?? ""
          : driver.teamId ?? "",
      ),
      expectedDriverId: driver.expectedDriverId
        ? String(driver.expectedDriverId)
        : "",
      startingPosition: gridPositionByDriver.has(
        driver.expectedDriverId ?? driver.id,
      )
        ? String(
            gridPositionByDriver.get(
              driver.expectedDriverId ?? driver.id,
            ),
          )
        : "",
      substitute: driver.replacement,
    };
  });
  return withDefaultResultRows(registeredRows, emptyRow);
}

export default function ResultsEditor({
  data,
  session,
  importPanel,
  sessionSwitch,
}: ResultsEditorProps) {
  const existingSession = data.selected?.sessions.find(
    (item) => item.session === session,
  );
  const storageKey = data.selected
    ? resultWorkspaceStorageKey(
        data.selected.race.id,
        data.selected.race.season.league.id,
        session,
      )
    : "";
  const [rows, setRows] = useState<RowState[]>(() =>
    initialRows(data, session),
  );
  const rowsRef = useRef(rows);
  // How many rows drive for each team: shown as 1/2 or 2/2, a full team is not offered elsewhere.
  const teamCountSignature = rows.map((row) => row.representedTeamId).filter(Boolean).sort().join(",");
  const teamCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of teamCountSignature ? teamCountSignature.split(",") : []) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }, [teamCountSignature]);
  const [gapMode, setGapMode] = useState<ResultGapMode>(
    existingSession?.draftPayload?.gapMode ??
      existingSession?.gapMode ??
      ResultGapMode.ToLeader,
  );
  // Only the short qualifying is driven now; the format choice stays for archived (old) seasons.
  const formatChoice = Boolean(data.selected?.race.season.archived);
  const [qualifyingFormat, setQualifyingFormat] = useState<QualifyingFormat | null>(
    formatChoice
      ? existingSession?.draftPayload?.qualifyingFormat ??
          existingSession?.qualifyingFormat ??
          null
      : QualifyingFormat.Short,
  );
  const publicationId = useId();
  const publicationKey = `result:${data.selected?.race.id ?? 0}:${data.selected?.race.season.league.id ?? 0}:${session}:${existingSession?.updatedAt ?? "new"}:${publicationId}`;
  const rowDragRef = useRef<{ source: string; target: string } | null>(null);
  const [rowDrag, setRowDrag] = useState<{ source: string; target: string } | null>(null);
  // Table zoom, remembered on this device.
  const [tableZoom, setTableZoom] = useState<number>(1);
  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(TABLE_ZOOM_KEY));
      if ((TABLE_ZOOMS as readonly number[]).includes(stored)) setTableZoom(stored);
    } catch {
      // Storage unavailable: 100 %.
    }
  }, []);
  const changeTableZoom = (step: number) => {
    const index = Math.max(0, Math.min(TABLE_ZOOMS.length - 1, (TABLE_ZOOMS as readonly number[]).indexOf(tableZoom) + step));
    const next = TABLE_ZOOMS[index];
    setTableZoom(next);
    try {
      window.localStorage.setItem(TABLE_ZOOM_KEY, String(next));
    } catch {
      // Not remembered – still applied.
    }
  };
  // "Tabelle leeren": every driver out, 22 free places; one step back is possible until reload.
  const [clearedRows, setClearedRows] = useState<RowState[] | null>(null);
  const [removedRow, setRemovedRow] = useState<{
    row: RowState;
    index: number;
  } | null>(null);
  const [dirty, setDirty] = useState(false);
  // Driver / team changes made here, carried over to the other sessions of the weekend on saving
  // (change a name in qualifying – the race follows, and the other way round).
  const [identityChanges, setIdentityChanges] = useState<SessionIdentityChange[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    existingSession?.updatedAt ?? null,
  );
  const [publishConfirmationOpen, setPublishConfirmationOpen] =
    useState(false);
  const editorViewport = useSyncExternalStore(
    subscribeEditorViewport,
    editorViewportSnapshot,
    serverEditorViewportSnapshot,
  );
  const publishSubmitRef = useRef<HTMLButtonElement>(null);
  const navigationApprovedRef = useRef(false);
  const [state, action, pending] = useActionState(
    saveResultsWithFinanceAction,
    initialSportsActionState,
  );
  // Result of the last save as a toast that is seen wherever you are in the long table.
  const [toast, setToast] = useState<{ status: string; message: string } | null>(null);
  useEffect(() => {
    if (!state.message || state.status === "idle") return;
    const show = window.setTimeout(() => setToast({ status: state.status, message: state.message }), 0);
    const hide = state.status === "success" ? window.setTimeout(() => setToast(null), 6000) : undefined;
    return () => { window.clearTimeout(show); if (hide) window.clearTimeout(hide); };
  }, [state]);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    if (!storageKey) return;
    const stored = window.sessionStorage.getItem(storageKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as {
        rows?: RowState[];
        gapMode?: ResultGapMode;
        qualifyingFormat?: QualifyingFormat | null;
      };
      const restoreTimer = window.setTimeout(() => {
        // Only a real difference is "unsaved"; the copy is written on every visit.
        const sameRows = JSON.stringify(parsed.rows ?? []) === JSON.stringify(rowsRef.current);
        if (parsed.rows?.length && !sameRows) {
          setRows(parsed.rows.map((row) => (!row.driverId && !row.driverQuery && screenshotGamertag(row.notes) ? { ...row, driverQuery: screenshotGamertag(row.notes) ?? "" } : row)));
          setDirty(true);
        }
        if (parsed.gapMode) {
          setGapMode(parsed.gapMode);
          setDirty(true);
        }
        if (parsed.qualifyingFormat && formatChoice) {
          setQualifyingFormat(parsed.qualifyingFormat);
          setDirty(true);
        }
      }, 0);
      return () => window.clearTimeout(restoreTimer);
    } catch {
      window.sessionStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    const persistTimer = window.setTimeout(() => {
      // Only real unsaved work is kept: an untouched copy would later hide changes saved from
      // the other session (e.g. a driver chosen in qualifying, carried over to the race).
      if (!dirty) {
        window.sessionStorage.removeItem(storageKey);
        return;
      }
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({ rows, gapMode, qualifyingFormat }),
      );
    }, 300);
    return () => window.clearTimeout(persistTimer);
  }, [dirty, gapMode, qualifyingFormat, rows, storageKey]);

  useEffect(() => {
    if (
      state.status !== "success" ||
      !state.persisted ||
      !state.completedAt
    ) {
      return;
    }
    if (storageKey) window.sessionStorage.removeItem(storageKey);
    const completionTimer = window.setTimeout(() => {
      setDirty(false);
      setIdentityChanges([]);
      setLastSavedAt(state.completedAt ?? null);
    }, 0);
    return () => window.clearTimeout(completionTimer);
  }, [state.completedAt, state.persisted, state.status, storageKey]);

  useEffect(() => {
    if (!dirty || !data.selected) return;
    const selected = data.selected;
    const message = unsavedResultWarning(
      selected.race.season.league.code,
    );
    const warnBeforeLeaving = (event: BeforeUnloadEvent): void => {
      if (navigationApprovedRef.current) return;
      event.preventDefault();
      event.returnValue = message;
    };
    const confirmLinkNavigation = (event: MouseEvent): void => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (!target || target.target === "_blank") return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      navigationApprovedRef.current = true;
    };
    const confirmFormNavigation = (event: SubmitEvent): void => {
      const form =
        event.target instanceof HTMLFormElement ? event.target : null;
      if (!form || form.id === "result-editor-form") return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      navigationApprovedRef.current = true;
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    document.addEventListener("click", confirmLinkNavigation, true);
    document.addEventListener("submit", confirmFormNavigation, true);
    return () =>
      {
        window.removeEventListener(
          "beforeunload",
          warnBeforeLeaving,
        );
        document.removeEventListener(
          "click",
          confirmLinkNavigation,
          true,
        );
        document.removeEventListener(
          "submit",
          confirmFormNavigation,
          true,
        );
      };
  }, [data.selected, dirty]);

  const selectedDriverIds = useMemo(
    () => rows.map((row) => row.driverId).filter(Boolean),
    [rows],
  );
  const selectedDriverSignature = selectedDriverIds.join(",");
  const hasDuplicateDriver =
    new Set(selectedDriverIds).size !== selectedDriverIds.length;
  // A not registered driver (lobby name only) is complete once a team is chosen; then it is
  // saved and published under that name.
  const hasIncompleteDriverRow = rows.some(
    (row) => !row.driverId && isPopulatedResultRow(row) && !(isGuestRow(row) && row.representedTeamId),
  );
  const normalizedGaps = useMemo(() => normalizeGaps(rows.map(
    (row, index) => session === ResultSession.Qualifying
      ? { milliseconds: index, lapsBehind: 0 }
      : parseGapInput(row.gapInput) ?? { milliseconds: null, lapsBehind: 0 },
  ), session === ResultSession.Qualifying ? ResultGapMode.ToLeader : gapMode), [gapMode, rows, session]);
  const historicalPenalties = useMemo(() => new Map(
    (existingSession?.results ?? []).map((result) => {
      const applications = result.penaltyApplications.filter(
        (application) => application.source !== ResultPenaltySource.Manual && application.active,
      );
      return [result.driverId, {
        penaltyMilliseconds: applications.reduce((sum, application) => sum + application.penaltyMilliseconds, 0),
        disqualified: applications.some((application) => application.disqualified),
      }] as const;
    }),
  ), [existingSession]);
  const deferredRows = useDeferredValue(rows);
  const { calculationByKey, fastestDrivers, pointsByKey } = useMemo(() => {
    const deferredGaps = normalizeGaps(deferredRows.map(
      (row, index) => session === ResultSession.Qualifying
        ? { milliseconds: index, lapsBehind: 0 }
        : parseGapInput(row.gapInput) ?? { milliseconds: null, lapsBehind: 0 },
    ), session === ResultSession.Qualifying ? ResultGapMode.ToLeader : gapMode);
    const calculated = calculateFinalClassification(deferredRows.map((row, index) => {
      const imported = historicalPenalties.get(Number(row.driverId)) ?? noHistoricalPenalty;
      return {
        key: row.key,
        order: index,
        status: row.status,
        gapToLeaderMs: deferredGaps.rows[index]?.gapToLeaderMs ?? null,
        lapsBehind: deferredGaps.rows[index]?.lapsBehind ?? 0,
        importedPenaltyMs: imported.penaltyMilliseconds,
        importedDisqualified: imported.disqualified,
        hasManualOverride: row.manualOverride,
        manualPenaltyMs: Math.max(0, Math.round(Number(row.manualPenaltySeconds || 0) * 1000)),
        manualDisqualified: row.manualDisqualified,
      };
    }));
    const calculations = new Map(calculated.map((result) => [result.key, result]));
    const fastest = fastestLapKeys(deferredRows.map((row) => ({
      key: row.key,
      fastestLapMs: parseFastestLapInput(row.fastestLapInput),
      status: calculations.get(row.key)?.effectiveStatus ?? row.status,
    })));
    const scoringPositions = new Map(data.scoring.positions.map((position) => [
      scoringPositionKey(position.session, position.position),
      position.points,
    ]));
    const rowByKey = new Map(deferredRows.map((row) => [row.key, row]));
    const points = new Map(calculated.map((result) => {
      const row = rowByKey.get(result.key);
      const score = session === ResultSession.Qualifying
        ? { driverBase: 0, driverBonus: 0, teamBase: 0, teamBonus: 0 }
        : calculateResultPoints({
            position: result.finalPosition,
            status: result.effectiveStatus,
            fastestLap: fastest.has(result.key),
            polePosition: row?.polePosition ?? false,
            classifiedPercentage: null,
            substitute: row?.substitute ?? false,
          }, session, data.scoring, scoringPositions, data.selected?.race.doublePoints ?? false);
      return [result.key, score.driverBase + score.driverBonus] as const;
    }));
    return { calculationByKey: calculations, fastestDrivers: fastest, pointsByKey: points };
  }, [data.scoring, data.selected?.race.doublePoints, deferredRows, gapMode, historicalPenalties, session]);

  // Qualifying: where each driver starts the race once grid penalties are applied.
  const gridStartByKey = useMemo(() => {
    if (session !== ResultSession.Qualifying || !rows.some((row) => Number(row.gridPenalty || 0) > 0)) return new Map<string, number>();
    const grid = applyGridPenalties(rows.map((row, index) => ({
      driverId: index,
      position: calculationByKey.get(row.key)?.finalPosition ?? index + 1,
      gridPenalty: Number(row.gridPenalty || 0),
    })));
    return new Map(rows.map((row, index) => [row.key, grid.get(index) ?? index + 1]));
  }, [calculationByKey, rows, session]);

  // Qualifying: lap time and gap to pole side by side.
  const gapToPoleByKey = useMemo(() => {
    const gaps = new Map<string, string>();
    if (session !== ResultSession.Qualifying) return gaps;
    const times = rows.map((row) => {
      const input = (row.qualifyingTimeInput || row.q3TimeInput || row.q2TimeInput || row.q1TimeInput).trim();
      // "+0.545" is a gap, not a lap time: flag it instead of treating it as the fastest lap.
      if (input.startsWith("+")) gaps.set(row.key, "Rundenzeit statt Abstand eintragen");
      return { key: row.key, ms: row.status === ResultStatus.Finished && input && !input.startsWith("+") ? parseFastestLapInput(input) : null };
    });
    const valid = times.filter((entry): entry is { key: string; ms: number } => entry.ms !== null && entry.ms > 0);
    if (!valid.length) return gaps;
    const pole = Math.min(...valid.map((entry) => entry.ms));
    for (const entry of valid) gaps.set(entry.key, entry.ms === pole ? "Pole" : `+${formatTiming(entry.ms - pole)}`);
    return gaps;
  }, [rows, session]);

  const updateRow = useCallback((rowKey: string, patch: Partial<RowState>): void => {
    setDirty(true);
    const before = rowsRef.current.find((row) => row.key === rowKey);
    if (before && patch.representedTeamId !== undefined && patch.driverId === undefined && patch.representedTeamId && patch.representedTeamId !== before.representedTeamId) {
      const from = rowIdentity(before);
      if (from) setIdentityChanges((current) => [...current, { from, to: { teamId: Number(patch.representedTeamId) } }]);
    }
    setRows((current) =>
      current.map((row) =>
        row.key === rowKey ? { ...row, ...patch } : row,
      ),
    );
  }, []);

  const selectDriver = useCallback((rowKey: string, driverId: number): void => {
    const driver = data.drivers.find((item) => item.id === driverId);
    if (!driver) return;
    const expectedDriver = driver.expectedDriverId
      ? data.drivers.find(
          (candidate) => candidate.id === driver.expectedDriverId,
        )
      : null;
    // A driver without a team in this season (e.g. one F lower) keeps the team already in the row.
    const previousRow = rowsRef.current.find((row) => row.key === rowKey);
    const currentTeam = previousRow?.representedTeamId ?? "";
    const teamId = (driver.replacement ? expectedDriver?.teamId : driver.teamId) ?? (currentTeam ? Number(currentTeam) : null);
    const from = previousRow ? rowIdentity(previousRow) : null;
    if (from && from.driverId !== driver.id) {
      setIdentityChanges((current) => [...current, { from, to: { driverId: driver.id, teamId: teamId ?? null, expectedDriverId: driver.expectedDriverId ?? null, substitute: driver.replacement } }]);
    }
    updateRow(rowKey, {
      driverId: String(driver.id),
      driverQuery: `${driver.name} · #${driver.number}`,
      representedTeamId: String(
        (driver.replacement
          ? expectedDriver?.teamId
          : driver.teamId) ?? currentTeam,
      ),
      expectedDriverId: driver.expectedDriverId
        ? String(driver.expectedDriverId)
        : "",
      substitute: driver.replacement,
    });
    // The driver is chosen now: drop the "Screenshot: … bitte Fahrer wählen" reminder.
    setRows((current) => current.map((row) => (row.key === rowKey && screenshotGamertag(row.notes) ? { ...row, notes: "" } : row)));
  }, [data.drivers, updateRow]);

  const moveRow = useCallback((rowKey: string, direction: -1 | 1): void => {
    setDirty(true);
    setRows((current) => {
      const index = current.findIndex((row) => row.key === rowKey);
      return index < 0 ? current : moveResultRow(current, index, direction);
    });
  }, []);

  const setRowDragState = useCallback((next: { source: string; target: string } | null) => {
    rowDragRef.current = next;
    setRowDrag(next);
  }, []);

  const startDraggingRow = useCallback((rowKey: string) => {
    setRowDragState({ source: rowKey, target: rowKey });
  }, [setRowDragState]);

  const hoverDraggingRow = useCallback((targetKey: string) => {
    const current = rowDragRef.current;
    if (current && current.target !== targetKey) setRowDragState({ ...current, target: targetKey });
  }, [setRowDragState]);

  const finishDraggingRow = useCallback((commit: boolean) => {
    const current = rowDragRef.current;
    setRowDragState(null);
    if (!commit || !current || current.source === current.target) return;
    setDirty(true);
    setRows((rowsNow) => {
      const draggedIndex = rowsNow.findIndex((row) => row.key === current.source);
      const targetIndex = rowsNow.findIndex((row) => row.key === current.target);
      if (draggedIndex < 0 || targetIndex < 0) return rowsNow;
      const next = [...rowsNow];
      const [dragged] = next.splice(draggedIndex, 1);
      next.splice(targetIndex, 0, dragged);
      return next;
    });
  }, [setRowDragState]);

  function addRow(): void {
    setDirty(true);
    setRows((current) => [
      ...current,
      {
        ...emptyRow(current.length + 1),
        key: crypto.randomUUID(),
      },
    ]);
  }

  const removeRow = useCallback((rowKey: string): void => {
    const rows = rowsRef.current;
    const index = rows.findIndex((row) => row.key === rowKey);
    const row = rows[index];
    if (!row || rows.length === 1 || index < 0) return;
    if (
      isPopulatedResultRow(row) &&
      !window.confirm(
        `Die ausgefüllte Fahrerzeile auf Position ${index + 1} wirklich entfernen?`,
      )
    ) {
      return;
    }

    const result = removeResultRow(rows, index);
    if (!result.removed) return;
    setDirty(true);
    setRows(result.rows);
    setRemovedRow({ row: result.removed, index });
  }, []);

  function clearTable(): void {
    if (!window.confirm(`Alle Fahrer aus dieser Tabelle entfernen und ${EMPTY_GRID_SIZE} freie Plätze anlegen? Gespeichert ist es erst mit „Speichern“ oder „Veröffentlichen“.`)) return;
    setClearedRows(rowsRef.current);
    setRemovedRow(null);
    setDirty(true);
    setRows(Array.from({ length: EMPTY_GRID_SIZE }, (_, index) => ({ ...emptyRow(index + 1), key: crypto.randomUUID() })));
  }
  function undoClear(): void {
    if (!clearedRows) return;
    setDirty(true);
    setRows(clearedRows);
    setClearedRows(null);
  }

  function undoRemove(): void {
    if (!removedRow) return;
    setDirty(true);
    setRows((current) =>
      restoreResultRow(current, removedRow.row, removedRow.index),
    );
    setRemovedRow(null);
  }

  function handleTableKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
  ): void {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.currentTarget !== event.target &&
        (event.target as HTMLElement).tagName === "TEXTAREA"
    ) {
      return;
    }
    const cells = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "[data-result-cell]:not([disabled])",
      ),
    );
    const index = cells.indexOf(event.target as HTMLElement);
    if (index >= 0 && index < cells.length - 1) {
      event.preventDefault();
      cells[index + 1].focus();
    }
  }

  if (!data.selected) return null;

  const submission = {
    leagueId: data.selected.race.season.league.id,
    raceId: data.selected.race.id,
    session,
    qualifyingFormat:
      session === ResultSession.Qualifying ? qualifyingFormat : null,
    publicationKey,
    gapMode,
    intent: "DRAFT",
    // Pressing "Speichern" / "Veröffentlichen" is the confirmation – the extra tick boxes at the
    // end of a long table were overlooked and saving silently failed.
    allowArchived: true,
    confirmLockedEdit: true,
    lockAfterSave: false,
    identityChanges,
    results: rows.map((row, index) => ({
        driverId: row.driverId ? Number(row.driverId) : null,
        // Not registered: entered under the lobby name (the server creates a guest driver).
        guestName: row.driverId ? null : row.driverQuery.trim() || null,
        representedTeamId: row.representedTeamId
          ? Number(row.representedTeamId)
          : null,
        expectedDriverId: row.expectedDriverId
          ? Number(row.expectedDriverId)
          : null,
        position: index + 1,
        startingPosition: row.startingPosition
          ? Number(row.startingPosition)
          : null,
        status: row.status,
        gapInput: session === ResultSession.Qualifying ? (index === 0 ? "Sieger" : `+0.${String(index).padStart(3, "0")}`) : row.gapInput,
        fastestLapInput: row.fastestLapInput,
        qualifyingTimeInput: row.qualifyingTimeInput,
        qualifyingLaps: Number(row.qualifyingLaps || 0),
        q1TimeInput: row.q1TimeInput,
        q1Laps: Number(row.q1Laps || 0),
        q2TimeInput: row.q2TimeInput,
        q2Laps: Number(row.q2Laps || 0),
        q3TimeInput: row.q3TimeInput,
        q3Laps: Number(row.q3Laps || 0),
        tireCompound: row.tireCompound,
        legacyFastestLap: row.legacyFastestLap,
        gapToWinnerSeconds: null,
        gapToPreviousSeconds: null,
        totalTimeSeconds: null,
        fastestLap: row.legacyFastestLap,
        polePosition: session === ResultSession.Qualifying ? index === 0 : row.polePosition,
        lapsCompleted: Number(row.lapsCompleted || 0),
        manualOverride: row.manualOverride,
        manualPenaltySeconds: Number(
          row.manualPenaltySeconds || 0,
        ),
        penaltySeconds: 0,
        manualDisqualified: row.manualDisqualified,
        manualOverrideReason: row.manualOverrideReason || null,
        licensePoints: Math.max(0, Math.min(20, Math.round(Number(row.licensePoints || 0)))),
        gridPenalty: session === ResultSession.Qualifying ? Math.max(0, Math.min(MAX_GRID_PENALTY, Math.round(Number(row.gridPenalty || 0)))) : 0,
        notes: row.notes || null,
        substitute: row.substitute,
      })),
  };
  const published =
    existingSession?.publicationStatus ===
    ResultPublicationStatus.Published;
  const draftDisabled =
    pending ||
    hasDuplicateDriver ||
    (session === ResultSession.Qualifying && qualifyingFormat === null) ||
    Boolean(normalizedGaps.error);
  const missingQualifyingFormat =
    session === ResultSession.Qualifying && qualifyingFormat === null;
  const validationDisabled =
    pending ||
    hasDuplicateDriver ||
    hasIncompleteDriverRow ||
    missingQualifyingFormat ||
    Boolean(normalizedGaps.error);
  // Not registered drivers are only a reminder: they are saved and published under their lobby name.
  const guestNames = rows.filter(isGuestRow).map((row) => row.driverQuery.trim());
  const guestsWithoutTeam = rows.filter((row) => isGuestRow(row) && !row.representedTeamId).length;
  const rowWithoutTeam = rows.some((row) => row.driverId && !row.representedTeamId);
  const publishDisabled =
    validationDisabled || selectedDriverIds.length === 0 || rowWithoutTeam;
  // A published result is saved by updating it (a draft would be refused by the server).
  const saveDisabled = published ? publishDisabled : draftDisabled;
  // Said next to the buttons, so a greyed-out "Speichern" / "Veröffentlichen" is never a mystery.
  const publishProblem = hasDuplicateDriver ? "Ein Fahrer steht doppelt in der Tabelle."
    : missingQualifyingFormat ? "Qualifying-Format wählen."
    : normalizedGaps.error ? `Abstand prüfen: ${normalizedGaps.error}`
    : hasIncompleteDriverRow ? "In einer Zeile fehlt der Fahrer – oder bei nicht registrierten das Team."
    : rowWithoutTeam ? "Bei einem Fahrer fehlt das Team – in der Zeile wählen."
    : selectedDriverIds.length === 0 ? "Noch kein Fahrer eingetragen."
    : null;
  const blockedReason = pending ? null
    : saveDisabled ? publishProblem
    : publishDisabled && publishProblem ? `Speichern geht – veröffentlichen erst: ${publishProblem}`
    : null;
  const raceDate = new Intl.DateTimeFormat("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: data.selected.race.timezone,
  }).format(new Date(data.selected.race.scheduledAt));
  const lastSavedLabel = lastSavedAt
    ? new Intl.DateTimeFormat("de-DE", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(lastSavedAt))
    : "Noch nicht gespeichert";
  const fastestDriverNames = rows
    .filter((row) => fastestDrivers.has(row.key))
    .flatMap((row) => {
      const driver = data.drivers.find(
        (candidate) => candidate.id === Number(row.driverId),
      );
      return driver ? [driver.name] : [];
    });
  const publishSummary = resultPublishSummary({
    driverIds: selectedDriverIds,
    fastestDriverNames,
  });
  // "Veröffentlichen F6": the session is chosen with the switch above, the league is what matters here.
  const publishLabel = `Veröffentlichen ${data.selected.race.season.league.code}`;
  const contextualState = state.status === "success" && state.persisted
    ? {
        ...state,
        message: `${data.selected.race.season.league.code} • ${data.selected.race.revealMystery ? data.selected.race.circuit : data.selected.race.name} • ${resultSessionLabels[session]} ${state.message.includes("veröffentlicht") ? "erfolgreich veröffentlicht." : "erfolgreich gespeichert."}`,
      }
    : state;


  return (
    <TeamCountContext.Provider value={teamCounts}>
    <div className="space-y-6">
      <ResultsContextHeader race={data.selected.race} session={session} raceDate={raceDate} published={published} dirty={dirty} pending={pending} lastSavedLabel={lastSavedLabel} sessionSwitch={sessionSwitch} actions={<>
            {blockedReason ? <p role="status" className="mr-auto min-w-0 text-left text-xs font-semibold text-amber-300">{blockedReason}</p> : null}
            <button
              form="result-editor-form"
              name="intent"
              value={published ? "PUBLISH" : "DRAFT"}
              disabled={saveDisabled}
              title={saveDisabled && blockedReason ? blockedReason : undefined}
              className="wizard-secondary-button min-h-11 justify-center"
            >
              <Save size={17} />
              Speichern
            </button>
            <button
              type="button"
              disabled={publishDisabled}
              onClick={() => setPublishConfirmationOpen(true)}
              className="wizard-primary-button min-h-11 justify-center"
            >
              {publishLabel}
            </button>
          </>} />

      <ActionMessage state={contextualState} />

      {importPanel}

      {session === ResultSession.Qualifying && formatChoice ? (
        <section className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-4 sm:p-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,28rem)] lg:items-end">
            <div>
              <p className="eyebrow">Manuelle Formatauswahl</p>
              <h3 className="mt-2 text-lg font-bold text-white">Qualifying-Format</h3>
              <p className="mt-2 text-sm text-blue-100">
                {qualifyingFormatRecommendation(data.drivers.filter((driver) => driver.registered).length).message}
              </p>
              <p className="mt-1 text-xs text-slate-400">Die endgültige Auswahl erfolgt manuell.</p>
            </div>
            <label className="master-label">
              Format auswählen
              <select
                value={qualifyingFormat ?? ""}
                onChange={(event) => {
                  const next = event.target.value as QualifyingFormat | "";
                  if (!next) return;
                  if (
                    qualifyingFormat === QualifyingFormat.Full &&
                    next === QualifyingFormat.Short &&
                    hasAdvancedQualifyingData(rows) &&
                    !window.confirm("Q2- oder Q3-Daten sind vorhanden. Zum kurzen Qualifying wechseln? Die Daten bleiben gespeichert und werden nur ausgeblendet.")
                  ) return;
                  setQualifyingFormat(next);
                  setDirty(true);
                }}
                className="form-control mt-2 min-h-12"
              >
                <option value="">Bitte manuell auswählen</option>
                {Object.values(QualifyingFormat).map((format) => (
                  <option key={format} value={format}>{qualifyingFormatLabels[format]}</option>
                ))}
              </select>
            </label>
          </div>
        </section>
      ) : null}

      {session !== ResultSession.Qualifying ? <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-white">
            Abstandsmodus
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Zeiten werden intern in Millisekunden normalisiert.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.values(ResultGapMode).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setGapMode(mode);
                setDirty(true);
              }}
              className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${
                gapMode === mode
                  ? "border-blue-500 bg-blue-500/15 text-blue-200"
                  : "border-slate-700 text-slate-300"
              }`}
            >
              {resultGapModeLabels[mode]}
            </button>
          ))}
        </div>
      </div> : null}

      {hasDuplicateDriver ||
      hasIncompleteDriverRow ||
      missingQualifyingFormat ||
      normalizedGaps.error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          {hasDuplicateDriver
            ? "Ein Fahrer wurde mehrfach ausgewählt. "
            : ""}
          {hasIncompleteDriverRow
            ? "Mindestens eine ausgefüllte Zeile hat noch keinen ausgewählten Fahrer. "
            : ""}
          {missingQualifyingFormat
            ? "Bitte das Qualifying-Format manuell auswählen. "
            : ""}
          {normalizedGaps.error}
        </div>
      ) : null}

      <form
        id="result-editor-form"
        data-tour="results-table"
        action={action}
        className="space-y-5"
      >
        <input
          type="hidden"
          name="submission"
          value={JSON.stringify(submission)}
        />
        <button
          ref={publishSubmitRef}
          type="submit"
          name="intent"
          value="PUBLISH"
          className="sr-only"
          tabIndex={-1}
        >
          Veröffentlichen
        </button>

        {guestNames.length ? (
          <p role="status" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
            <strong className="font-black">Erinnerung: {guestNames.length} {guestNames.length === 1 ? "Fahrer ist" : "Fahrer sind"} nicht registriert</strong> ({guestNames.slice(0, 4).join(", ")}{guestNames.length > 4 ? " …" : ""}).
            {" "}Sie werden mit ihrem Lobbynamen gespeichert und veröffentlicht.
            {guestsWithoutTeam ? <> Bei {guestsWithoutTeam} {guestsWithoutTeam === 1 ? "fehlt" : "fehlen"} noch das Team – in der Zeile wählen.</> : null}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-slate-300">{rows.length} Plätze</p>
            <button type="button" onClick={clearTable} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-3 text-sm font-bold text-slate-200 transition hover:border-rose-500/60 hover:bg-rose-500/10 hover:text-rose-200">
              <Trash2 size={16} /> Tabelle leeren
            </button>
          </div>
          <div role="group" aria-label="Tabellengröße" className="flex items-center gap-1 rounded-xl border border-slate-800 bg-black/20 p-1">
            <button type="button" onClick={() => changeTableZoom(-1)} disabled={tableZoom === TABLE_ZOOMS[0]} aria-label="Verkleinern – mehr Fahrer auf einmal sehen" className="grid size-11 place-items-center rounded-lg text-slate-200 hover:bg-white/5 disabled:opacity-30"><ZoomOut size={18} /></button>
            <span className="w-14 text-center text-sm font-black tabular-nums text-white" aria-live="polite">{Math.round(tableZoom * 100)} %</span>
            <button type="button" onClick={() => changeTableZoom(1)} disabled={tableZoom === TABLE_ZOOMS[TABLE_ZOOMS.length - 1]} aria-label="Vergrößern" className="grid size-11 place-items-center rounded-lg text-slate-200 hover:bg-white/5 disabled:opacity-30"><ZoomIn size={18} /></button>
          </div>
        </div>

        {editorViewport !== "mobile" ? <div
          className="hidden max-h-[calc(100dvh-5rem)] overflow-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-background-elevated)] shadow-[var(--shadow-card)] lg:block"
          onKeyDown={handleTableKeyDown}
        >
          <table className="min-w-[980px] w-full border-collapse text-sm" style={{ zoom: tableZoom }}>
            <thead className="sticky top-0 z-20 bg-[var(--color-background-elevated)] text-left text-[0.68rem] uppercase tracking-[0.13em] text-[var(--color-text-muted)] shadow-lg">
              <tr>
                <th className="sticky left-0 z-30 w-20 bg-[var(--color-background-elevated)] px-3 py-3">
                  Pos.
                </th>
                <th className="sticky left-20 z-30 min-w-64 bg-[var(--color-background-elevated)] px-3 py-3">
                  Fahrer
                </th>
                <th className="min-w-40 px-3 py-3">Team</th>
                <th className="min-w-36 px-3 py-3">Status</th>
                <th className="min-w-36 px-3 py-3">{session === ResultSession.Qualifying ? "Rundenzeit" : "Zeit / Gap"}</th>
                {session !== ResultSession.Qualifying ? <th className="min-w-36 px-3 py-3">Fastest Lap</th> : <th className="min-w-28 px-3 py-3">Abstand</th>}
                <th className="min-w-24 px-3 py-3 text-right">
                  Punkte
                </th>
                <th className="min-w-56 px-3 py-3">Zusatzdaten</th>
                <th className="w-32 px-3 py-3">
                  Sortieren / Entfernen
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <DesktopRow
                  key={row.key}
                  row={row}
                  index={index}
                  rowCount={rows.length}
                  selectedDriverIds={selectedDriverSignature}
                  data={data}
                  session={session}
                  qualifyingFormat={qualifyingFormat}
                  calculation={calculationByKey.get(row.key)}
                  points={pointsByKey.get(row.key) ?? 0}
                  fastest={fastestDrivers.has(row.key)}
                  gapToPole={gapToPoleByKey.get(row.key)}
                  gridStart={gridStartByKey.get(row.key)}
                  imported={historicalPenalties.get(Number(row.driverId)) ?? noHistoricalPenalty}
                  onUpdate={updateRow}
                  onSelectDriver={selectDriver}
                  onMove={moveRow}
                  onRemove={removeRow}
                  dragSource={rowDrag?.source === row.key}
                  dropTarget={rowDrag !== null && rowDrag.target === row.key && rowDrag.source !== row.key}
                  onDragStart={startDraggingRow}
                  onDragHover={hoverDraggingRow}
                  onDragEnd={finishDraggingRow}
                />
              ))}
            </tbody>
          </table>
        </div> : null}

        {editorViewport !== "desktop" ? <div className="space-y-4 lg:hidden" style={{ zoom: tableZoom }}>
          {rows.map((row, index) => (
              <MobileRow
                key={row.key}
                row={row}
                index={index}
                rowCount={rows.length}
                selectedDriverIds={selectedDriverSignature}
                data={data}
              session={session}
              qualifyingFormat={qualifyingFormat}
              calculation={calculationByKey.get(row.key)}
              points={pointsByKey.get(row.key) ?? 0}
              fastest={fastestDrivers.has(row.key)}
              gapToPole={gapToPoleByKey.get(row.key)}
              gridStart={gridStartByKey.get(row.key)}
                imported={historicalPenalties.get(Number(row.driverId)) ?? noHistoricalPenalty}
                onUpdate={updateRow}
                onSelectDriver={selectDriver}
                onMove={moveRow}
                onRemove={removeRow}
            />
          ))}
        </div> : null}

        <button
          type="button"
          onClick={addRow}
          className="wizard-secondary-button min-h-12 w-full justify-center"
        >
          <Plus size={18} /> Fahrer hinzufügen
        </button>

        {clearedRows ? (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-sm text-blue-100 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>Tabelle geleert – {EMPTY_GRID_SIZE} freie Plätze. Noch nicht gespeichert.</span>
            <button
              type="button"
              onClick={undoClear}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-400/50 px-4 font-semibold text-blue-100"
            >
              <Undo2 size={17} />
              Rückgängig
            </button>
          </div>
        ) : null}

        {removedRow ? (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-sm text-blue-100 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>
              Fahrerzeile von Position {removedRow.index + 1} wurde
              entfernt.
            </span>
            <button
              type="button"
              onClick={undoRemove}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-400/50 px-4 font-semibold text-blue-100"
            >
              <Undo2 size={17} />
              Rückgängig
            </button>
          </div>
        ) : null}

        {published ? (
          <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">
            Dieses Ergebnis ist veröffentlicht. „Speichern“ übernimmt deine Änderungen direkt ins veröffentlichte Ergebnis – WM-Tabellen werden neu berechnet.
          </p>
        ) : null}

        <details className="rounded-2xl border border-slate-800 bg-slate-950/35">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-semibold text-slate-300">Erweitert · Eingaben prüfen</summary>
          <div className="flex flex-col gap-3 border-t border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-400">Prüft die Eingaben ohne sie zu speichern oder zu veröffentlichen.</p>
            <button name="intent" value="VALIDATE" disabled={validationDisabled} className="wizard-secondary-button min-h-11 justify-center"><ShieldCheck size={17} /> Eingaben prüfen</button>
          </div>
        </details>
        <ActionMessage state={contextualState} />
        <div data-tour="results-publish" className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 grid grid-cols-2 gap-2 rounded-2xl border border-[color-mix(in_srgb,var(--page-accent)_25%,transparent)] bg-[color-mix(in_srgb,var(--color-background-elevated)_95%,transparent)] p-3 shadow-[var(--shadow-card)] backdrop-blur lg:hidden">
          <button
            name="intent"
            value={published ? "PUBLISH" : "DRAFT"}
            disabled={saveDisabled}
            className="wizard-secondary-button min-h-12 justify-center px-2 text-xs"
          >
            Speichern
          </button>
          <button
            type="button"
            disabled={publishDisabled}
            onClick={() => setPublishConfirmationOpen(true)}
            className="wizard-primary-button min-h-12 justify-center px-2 text-xs"
          >
            {publishLabel}
          </button>
          {blockedReason ? <p role="status" className="col-span-2 text-center text-xs font-semibold text-amber-300">{blockedReason}</p> : null}
        </div>
      </form>

      {toast ? (
        <div
          role={toast.status === "error" ? "alert" : "status"}
          className={`fixed inset-x-3 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] z-50 flex items-start gap-3 rounded-2xl border p-4 text-sm font-semibold shadow-[var(--shadow-card)] backdrop-blur sm:inset-x-auto sm:right-6 sm:max-w-md lg:bottom-6 ${toast.status === "error" ? "border-red-500/40 bg-red-950/90 text-red-100" : "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"}`}
        >
          <span className="min-w-0 flex-1">{toast.status === "error" ? "Nicht gespeichert: " : ""}{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Meldung schließen" className="-m-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-white/10"><X size={16} /></button>
        </div>
      ) : null}

      {publishConfirmationOpen ? (
        <div
          role="presentation"
          className="fixed inset-0 z-50 grid place-items-end bg-slate-950/85 backdrop-blur-sm sm:place-items-center sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !pending) {
              setPublishConfirmationOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-result-title"
            className="w-full max-w-xl rounded-t-3xl border border-[color-mix(in_srgb,var(--page-accent)_25%,transparent)] bg-[var(--color-card)] p-6 shadow-[var(--shadow-card)] sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow">Veröffentlichung prüfen</p>
                <h2
                  id="publish-result-title"
                  className="mt-2 text-2xl font-black text-white"
                >
                  {session === ResultSession.Qualifying ? "Qualifying jetzt veröffentlichen?" : session === ResultSession.Race ? "Rennergebnis jetzt veröffentlichen?" : "Sprintergebnis jetzt veröffentlichen?"}
                  <span className="mt-2 block text-base font-semibold text-slate-300">
                  Du veröffentlichst das Ergebnis für{" "}
                  {data.selected.race.season.league.code} –{" "}
                  {data.selected.race.name}.
                  </span>
                </h2>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => setPublishConfirmationOpen(false)}
                aria-label="Dialog schließen"
                className="grid min-h-11 min-w-11 place-items-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
            <dl className="mt-6 grid gap-3 rounded-2xl border border-slate-800 bg-slate-950/45 p-4 sm:grid-cols-2">
              <PublishFact
                label="Liga"
                value={data.selected.race.season.league.code}
              />
              <PublishFact
                label="Rennen"
                value={`Runde ${data.selected.race.round} · ${data.selected.race.name}`}
              />
              <PublishFact
                label="Strecke"
                value={data.selected.race.revealMystery ? data.selected.race.circuit : "Mystery Track – geschützt"}
              />
              <PublishFact
                label="Session"
                value={resultSessionLabels[session]}
              />
              {session === ResultSession.Qualifying && qualifyingFormat ? (
                <PublishFact label="Qualifying-Format" value={qualifyingFormatLabels[qualifyingFormat]} />
              ) : null}
              <PublishFact
                label="Fahrer"
                value={String(publishSummary.driverCount)}
              />
              <PublishFact
                label="Schnellste Runde"
                value={
                  publishSummary.fastestDriverNames.length > 0
                    ? publishSummary.fastestDriverNames.join(", ")
                    : "Nicht gesetzt"
                }
              />
              <PublishFact
                label="Punkte"
                value="Fahrer- und Team-WM werden neu berechnet"
              />
            </dl>
            <p className="mt-4 text-sm leading-6 text-slate-400">
              Liga, Rennen und Sitzung werden beim Speichern erneut
              serverseitig geprüft. Die bestehende Punkte- und
              Meisterschaftslogik bleibt maßgeblich; historische
              Ergebnisstrafen bleiben erhalten.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setPublishConfirmationOpen(false)}
                className="wizard-secondary-button min-h-12 justify-center"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setPublishConfirmationOpen(false);
                  publishSubmitRef.current?.click();
                }}
                className="wizard-primary-button min-h-12 justify-center"
              >
                {publishLabel}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {existingSession ? (
        <details className="rounded-2xl border border-red-500/20 bg-red-500/5">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-semibold text-red-200">Gefahrenbereich · Ergebnis löschen</summary>
          <div className="p-4 pt-0"><DeleteResultForm raceId={data.selected.race.id} leagueId={data.selected.race.season.league.id} session={session} locked={published || Boolean(existingSession.lockedAt) || data.selected.race.status === "COMPLETED"} /></div>
        </details>
      ) : null}
    </div>
    </TeamCountContext.Provider>
  );
}

function PublishFact({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 font-semibold text-white">{value}</dd>
    </div>
  );
}

type SharedRowProps = {
  row: RowState;
  index: number;
  rowCount: number;
  selectedDriverIds: string;
  data: ResultAdminData;
  session: ResultSession;
  qualifyingFormat: QualifyingFormat | null;
  calculation: ReturnType<
    typeof calculateFinalClassification
  >[number] | undefined;
  points: number;
  fastest: boolean;
  /** Qualifying: gap to the pole time ("Pole", "+0.545"), shown next to the lap time. */
  gapToPole?: string;
  /** Qualifying: race start position after grid penalties. */
  gridStart?: number;
  imported: HistoricalPenaltySummary;
  onUpdate: (rowKey: string, patch: Partial<RowState>) => void;
  onSelectDriver: (rowKey: string, driverId: number) => void;
  onMove: (rowKey: string, direction: -1 | 1) => void;
  onRemove: (rowKey: string) => void;
};

function DriverPicker({
  row, selectedDriverIds, data, onUpdate, onSelectDriver, compact = false,
}: {
  row: RowState;
  selectedDriverIds: string;
  data: ResultAdminData;
  onUpdate: (patch: Partial<RowState>) => void;
  onSelectDriver: (driverId: number) => void;
  compact?: boolean;
}) {
  const selectedIds = new Set(selectedDriverIds.split(",").filter(Boolean).map(Number));
  selectedIds.delete(Number(row.driverId));
  const current = row.driverId ? data.drivers.find((driver) => driver.id === Number(row.driverId)) : undefined;
  // While the field still shows the chosen driver's label, offer every available driver
  // (the label itself, "Name · #12", would otherwise filter the list down to nothing).
  const showAll = current !== undefined && row.driverQuery === `${current.name} · #${current.number}`;
  const available = data.drivers.filter((driver) => !selectedIds.has(driver.id));
  const matching = available.filter((driver) => showAll || matchesDriverSearch(driver, row.driverQuery));
  // A gamertag from a screenshot (or any name that matches nobody): offer every driver, most similar first.
  const gamertag = !current ? screenshotGamertag(row.notes) : null;
  const similar = !current && row.driverQuery.trim() && (matching.length === 0 || (gamertag !== null && row.driverQuery === gamertag));
  const suggestions = similar
    ? [...available].sort((a, b) => driverSimilarity(row.driverQuery, a) - driverSimilarity(row.driverQuery, b) || a.name.localeCompare(b.name, "de"))
    : matching;
  return (
    <DriverSearchCombobox
      value={row.driverQuery}
      selectedId={current?.id ?? null}
      selectOnFocus={gamertag !== null && row.driverQuery === gamertag}
      hint={similar ? `Ähnliche Fahrer zu „${row.driverQuery.trim()}“ – antippen zum Übernehmen` : undefined}
      compact={compact}
      onQueryChange={(driverQuery) => onUpdate({ driverQuery, driverId: "", representedTeamId: "" })}
      onSelect={onSelectDriver}
      options={suggestions.map((driver) => ({
        id: driver.id,
        content: <>
          <CountryFlag countryCode={null} fallbackFlag={driver.flag} size="sm" />
          <span className="min-w-0">
            <span className="block truncate font-medium text-white">#{driver.number} {driver.name}</span>
            {/* The game shows the EA name: it is what to compare with the screenshot or lobby. */}
            <span className="block truncate text-xs text-slate-400">
              {driver.eaName ? <span className="text-slate-300">EA: {driver.eaName}</span> : <span className="text-amber-300">EA-Name fehlt</span>}
              {driver.discordName ? ` · ${driver.discordName}` : ""}
              {driver.fromLeague ? ` · aus ${driver.fromLeague}` : ""}
              {driver.replacement ? " · Ersatzfahrer" : ""}
              {!driver.replacement && driver.teamId === null ? " · kein Team – bitte wählen" : ""}
            </span>
          </span>
        </>,
      }))}
    />
  );
}

/** A row with a name typed or read from a screenshot that matches no registered driver. */
/** Who a row stands for before a change: the chosen driver, or the lobby name of an unregistered one. */
function rowIdentity(row: RowState): SessionIdentityChange["from"] | null {
  if (row.driverId) return { driverId: Number(row.driverId), name: null };
  const name = (screenshotGamertag(row.notes) ?? row.driverQuery).trim();
  return name ? { driverId: null, name } : null;
}

function isGuestRow(row: RowState): boolean {
  return !row.driverId && row.driverQuery.trim().length >= 2;
}

/** Reminder under the name: this one is not registered and is entered under the lobby name. */
function GuestHint({ row }: { row: RowState }) {
  return (
    <span className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
      <span className="truncate">Nicht registriert – wird als „{row.driverQuery.trim()}“ eingetragen</span>
    </span>
  );
}

/** Drivers per team in a session: two race for each team. */
const TEAM_SEATS = 2;
const TeamCountContext = createContext<ReadonlyMap<string, number>>(new Map());

/** Team choices with "1/2" / "2/2"; a full team is only listed in the rows that already use it. */
function TeamOptions({ teams, current }: { teams: ResultAdminData["teams"]; current: string }) {
  const counts = useContext(TeamCountContext);
  return (
    <>
      {teams.map((item) => {
        const count = counts.get(String(item.id)) ?? 0;
        if (count >= TEAM_SEATS && String(item.id) !== current) return null;
        return <option key={item.id} value={item.id}>{item.shortName} · {item.name} · {count}/{TEAM_SEATS}</option>;
      })}
    </>
  );
}

/** Shown instead of the team label when the driver has no team in this season yet. */
function MissingTeamSelect({
  row,
  teams,
  onUpdate,
}: {
  row: RowState;
  teams: ResultAdminData["teams"];
  onUpdate: (patch: Partial<RowState>) => void;
}) {
  return (
    <select
      value={row.representedTeamId}
      onChange={(event) => onUpdate({ representedTeamId: event.target.value })}
      aria-label="Team für diesen Fahrer wählen"
      className="form-control min-h-11 min-w-36 border-amber-500/60 text-amber-100"
    >
      <option value="">Team wählen…</option>
      <TeamOptions teams={teams} current={row.representedTeamId} />
    </select>
  );
}

function penaltyPatch(row: RowState, patch: { seconds?: number; disqualified?: boolean }): Partial<RowState> {
  const seconds = Math.max(0, patch.seconds ?? Number(row.manualPenaltySeconds || 0));
  const disqualified = patch.disqualified ?? row.manualDisqualified;
  return {
    manualPenaltySeconds: String(Math.round(seconds * 1000) / 1000),
    manualDisqualified: disqualified,
    // A time penalty or DSQ is stored as manual race-control penalty.
    manualOverride: seconds > 0 || disqualified,
  };
}

/** Qualifying: grid penalty instead of time penalties – the driver starts the race further back. */
function GridPenaltyBar({
  row,
  position,
  gridStart,
  onUpdate,
}: {
  row: RowState;
  position: number;
  gridStart?: number;
  onUpdate: (patch: Partial<RowState>) => void;
}) {
  const places = Math.max(0, Math.round(Number(row.gridPenalty || 0)));
  const preset = (GRID_PENALTY_OPTIONS as readonly number[]).includes(places);
  return (
    <div className={`mb-2 min-w-60 rounded-md border p-2 ${places > 0 ? "border-amber-500/40 bg-amber-500/[0.06]" : "border-slate-800"}`}>
      <label className="block">
        <span className="mb-1 block text-[0.65rem] font-black uppercase tracking-[0.1em] text-amber-200">Grid-Strafe</span>
        <select
          data-result-cell
          value={String(places)}
          onChange={(event) => onUpdate({ gridPenalty: event.target.value })}
          aria-label="Grid-Strafe in Startplätzen"
          className="form-control min-h-11 font-bold"
        >
          <option value="0">Keine</option>
          {GRID_PENALTY_OPTIONS.map((option) => <option key={option} value={option}>{option} Plätze zurück</option>)}
          {places > 0 && !preset ? <option value={places}>{places} Plätze zurück</option> : null}
        </select>
      </label>
      {places > 0 && gridStart ? (
        <p className="mt-1.5 text-xs font-semibold text-amber-200">Q P{position} → startet im Rennen von P{gridStart}</p>
      ) : null}
    </div>
  );
}

/** Always visible penalty fields directly in the result row: seconds + penalty points. */
function PenaltyQuickBar({
  row,
  onUpdate,
}: {
  row: RowState;
  onUpdate: (patch: Partial<RowState>) => void;
}) {
  const hasPenalty =
    Number(row.manualPenaltySeconds || 0) > 0 || Number(row.licensePoints || 0) > 0 || row.manualDisqualified;
  return (
    <div className={`mb-2 grid min-w-60 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 rounded-md border p-2 ${hasPenalty ? "border-red-500/40 bg-red-500/[0.06]" : "border-slate-800"}`}>
      <label className="block">
        <span className="mb-1 block text-[0.65rem] font-black uppercase tracking-[0.1em] text-amber-200">Strafe (s)</span>
        <input
          data-result-cell
          type="number"
          inputMode="decimal"
          min="0"
          step="1"
          placeholder="0"
          value={row.manualPenaltySeconds === "0" ? "" : row.manualPenaltySeconds}
          onChange={(event) => onUpdate(penaltyPatch(row, { seconds: Number(event.target.value || 0) }))}
          aria-label="Zeitstrafe in Sekunden"
          className="form-control min-h-11 text-center font-black tabular-nums"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[0.65rem] font-black uppercase tracking-[0.1em] text-red-200">Strafpkt.</span>
        <input
          data-result-cell
          type="number"
          inputMode="numeric"
          min="0"
          max="20"
          step="1"
          placeholder="0"
          value={row.licensePoints === "0" ? "" : row.licensePoints}
          onChange={(event) => onUpdate({ licensePoints: String(Math.max(0, Math.min(20, Math.round(Number(event.target.value || 0))))) })}
          aria-label="Strafpunkte"
          className="form-control min-h-11 text-center font-black tabular-nums"
        />
      </label>
      <button
        type="button"
        onClick={() => onUpdate(penaltyPatch(row, { disqualified: !row.manualDisqualified }))}
        aria-pressed={row.manualDisqualified}
        aria-label={row.manualDisqualified ? "Disqualifikation aufheben" : "Fahrer disqualifizieren"}
        className={`min-h-11 rounded-md border px-3 text-xs font-black uppercase tracking-[0.08em] transition ${
          row.manualDisqualified
            ? "border-red-500 bg-red-600 text-white"
            : "border-slate-700 text-slate-300 hover:border-red-500/60 hover:text-red-200"
        }`}
      >
        DSQ
      </button>
    </div>
  );
}

function PenaltyEditor({
  row,
  imported,
  onUpdate,
}: {
  row: RowState;
  imported: HistoricalPenaltySummary;
  onUpdate: (patch: Partial<RowState>) => void;
}) {
  const hasPenalty =
    Number(row.manualPenaltySeconds || 0) > 0 || row.manualDisqualified || Number(row.licensePoints || 0) > 0;
  const hasHistorical = imported.disqualified || imported.penaltyMilliseconds > 0;
  if (!hasPenalty && !hasHistorical) return null;
  return (
    <div className="space-y-3 rounded-md border border-red-500/25 bg-red-500/[0.04] p-3 text-xs">
      <p className="text-[0.68rem] font-black uppercase tracking-[0.14em] text-red-200">Strafe – Grund</p>
      {hasHistorical ? (
        <p className="rounded-md border border-slate-700 bg-black/30 p-2 text-slate-300">
          Historische Strafe: {imported.disqualified ? "DSQ" : `+${formatTiming(imported.penaltyMilliseconds)}`}
        </p>
      ) : null}
      {hasPenalty ? (
        <input
          data-result-cell
          value={row.manualOverrideReason}
          onChange={(event) => onUpdate({ manualOverrideReason: event.target.value })}
          placeholder="Grund (optional), z. B. Track Limits, Kollision"
          className="form-control"
        />
      ) : null}
    </div>
  );
}

function scrollContainerOf(element: HTMLElement | null): HTMLElement | null {
  for (let node = element?.parentElement ?? null; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

/** Grip that moves exactly one row (pointer drag; arrow keys as fallback). */
function RowDragHandle({
  rowKey,
  position,
  onDragStart,
  onDragHover,
  onDragEnd,
  onMove,
}: {
  rowKey: string;
  position: number;
  onDragStart: (rowKey: string) => void;
  onDragHover: (rowKey: string) => void;
  onDragEnd: (commit: boolean) => void;
  onMove: (rowKey: string, direction: -1 | 1) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Position ${position} verschieben (ziehen oder Pfeiltasten)`}
      className="flex size-8 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded text-slate-500 transition hover:bg-white/5 hover:text-white active:cursor-grabbing"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        window.getSelection()?.removeAllRanges();
        event.currentTarget.setPointerCapture(event.pointerId);
        onDragStart(rowKey);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const target = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLElement>("[data-row-key]");
        if (target?.dataset.rowKey) onDragHover(target.dataset.rowKey);
        const edge = 72;
        const step = event.clientY < edge ? -18 : event.clientY > window.innerHeight - edge ? 18 : 0;
        if (step) {
          const container = scrollContainerOf(event.currentTarget);
          if (container) container.scrollBy(0, step);
          else window.scrollBy(0, step);
        }
      }}
      onPointerUp={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        event.currentTarget.releasePointerCapture(event.pointerId);
        onDragEnd(true);
      }}
      onPointerCancel={() => onDragEnd(false)}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          onMove(rowKey, event.key === "ArrowUp" ? -1 : 1);
        }
      }}
    >
      <GripVertical size={16} />
    </button>
  );
}

function DesktopRowComponent({
  row,
  index,
  rowCount,
  selectedDriverIds,
  data,
  session,
  qualifyingFormat,
  calculation,
  points,
  fastest,
  gapToPole,
  gridStart,
  imported,
  onUpdate,
  onSelectDriver,
  onMove,
  onRemove,
  dragSource,
  dropTarget,
  onDragStart,
  onDragHover,
  onDragEnd,
}: SharedRowProps & {
  dragSource: boolean;
  dropTarget: boolean;
  onDragStart: (rowKey: string) => void;
  onDragHover: (rowKey: string) => void;
  onDragEnd: (commit: boolean) => void;
}) {
  const update = useCallback((patch: Partial<RowState>) => onUpdate(row.key, patch), [onUpdate, row.key]);
  const select = useCallback((driverId: number) => onSelectDriver(row.key, driverId), [onSelectDriver, row.key]);
  const driver = data.drivers.find(
    (candidate) => candidate.id === Number(row.driverId),
  );
  const team = data.teams.find(
    (candidate) =>
      candidate.id === Number(row.representedTeamId),
  );
  const guest = isGuestRow(row);
  return (
    <tr
      data-row-key={row.key}
      className={`border-t align-top hover:bg-slate-900/50 ${dragSource ? "opacity-40" : ""} ${dropTarget ? "[&>td]:bg-blue-500/15! [&>td]:shadow-[inset_0_2px_0_var(--color-primary)]" : ""} ${
        row.status === ResultStatus.Dsq
          ? "border-red-500/30 bg-red-500/5"
          : row.status === ResultStatus.Dnf
            ? "border-orange-500/25 bg-orange-500/5"
            : row.status === ResultStatus.Dns
              ? "border-slate-700 bg-slate-800/20"
              : "border-slate-800"
      }`}
    >
      <td className={`sticky left-0 z-10 bg-slate-950 px-3 py-3 ${guest ? "shadow-[inset_4px_0_0_#facc15]" : ""}`}>
        <div className="flex items-center gap-2">
          <RowDragHandle
            rowKey={row.key}
            position={index + 1}
            onDragStart={onDragStart}
            onDragHover={onDragHover}
            onDragEnd={onDragEnd}
            onMove={onMove}
          />
          <span className="font-mono font-bold text-blue-300">
            {index + 1}
          </span>
        </div>
        {calculation?.finalPosition && calculation.finalPosition !== index + 1 ? <span className="mt-1 block text-[10px] text-amber-300">Final P{calculation.finalPosition}</span> : null}
      </td>
      <td className="sticky left-20 z-10 bg-slate-950 px-3 py-3">
        <DriverPicker
          row={row}
          selectedDriverIds={selectedDriverIds}
          data={data}
          onUpdate={update}
          onSelectDriver={select}
        />
        {driver?.replacement ? (
          <span className="mt-1 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
            Ersatzfahrer
          </span>
        ) : null}
        {driver?.fromLeague ? (
          <span className="ml-1 mt-1 inline-block rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-200">
            aus {driver.fromLeague}
          </span>
        ) : null}
        {guest ? <GuestHint row={row} /> : null}
      </td>
      <td className="px-3 py-3">{!team && (row.driverId || guest) ? <MissingTeamSelect row={row} teams={data.teams} onUpdate={update} /> : <span className="flex min-w-0 items-center gap-2 text-slate-300">{team ? <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="xs" /> : null}<span className="truncate">{team?.shortName ?? "Automatisch"}</span></span>}</td>
      <td className="px-3 py-3">
        <select
          data-result-cell
          value={row.status}
          onChange={(event) =>
            update({
              status: event.target.value as ResultStatus,
            })
          }
          className="form-control"
        >
          {Object.values(ResultStatus)
            .filter((status) => status !== ResultStatus.Retired)
            .map((status) => (
              <option key={status} value={status}>
                {editorStatusLabel(session, status)}
              </option>
            ))}
        </select>
      </td>
      <td className="px-3 py-3">
        <input
          data-result-cell
          value={session === ResultSession.Qualifying ? row.qualifyingTimeInput : row.gapInput}
          onChange={(event) =>
            update(session === ResultSession.Qualifying ? { qualifyingTimeInput: event.target.value } : { gapInput: event.target.value })
          }
          placeholder={session === ResultSession.Qualifying ? "1:21.456" : index === 0 ? "Sieger" : "+4.321"}
          className="form-control"
        />
      </td>
      {session === ResultSession.Qualifying ? (
        <td className="px-3 py-3 font-mono text-sm tabular-nums">
          <span className={gapToPole === "Pole" ? "font-bold text-violet-300" : gapToPole?.startsWith("+") ? "text-slate-300" : "font-sans text-xs font-semibold text-amber-300"}>{gapToPole ?? "–"}</span>
        </td>
      ) : null}
      {session !== ResultSession.Qualifying ? <td className="px-3 py-3">
        <input
          data-result-cell
          value={row.fastestLapInput}
          onChange={(event) =>
            update({ fastestLapInput: event.target.value })
          }
          placeholder="1:21.456"
          className={`form-control ${
            fastest ? "border-violet-400 text-violet-200" : ""
          }`}
        />
        {fastest ? (
          <span className="mt-1 block text-xs text-violet-300">
            Schnellste Runde
          </span>
        ) : null}
      </td> : null}
      <td className="px-3 py-4 text-right font-mono font-bold text-white">
        {points}
      </td>
      <td className="px-3 py-3">
        {session === ResultSession.Qualifying
          ? <GridPenaltyBar row={row} position={calculation?.finalPosition ?? index + 1} gridStart={gridStart} onUpdate={update} />
          : <PenaltyQuickBar row={row} onUpdate={update} />}
        <details className="min-w-52 rounded-lg border border-slate-800 bg-slate-950/50">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-semibold text-slate-300">Grund, Team & Details</summary>
          <div className="space-y-3 border-t border-slate-800 p-3">
            <label className="master-label">Team überschreiben<select value={row.representedTeamId} onChange={(event) => update({ representedTeamId: event.target.value })} className="form-control mt-1 min-h-11"><option value="">Team wählen</option><TeamOptions teams={data.teams} current={row.representedTeamId} /></select></label>
            {session === ResultSession.Qualifying ? <>
              {qualifyingFormat === QualifyingFormat.Full ? <div className="grid gap-2"><AdvancedTiming label="Q1-Zeit" value={row.q1TimeInput} onChange={(value) => update({ q1TimeInput: value })} /><AdvancedTiming label="Q2-Zeit" value={row.q2TimeInput} onChange={(value) => update({ q2TimeInput: value })} /><AdvancedTiming label="Q3-Zeit" value={row.q3TimeInput} onChange={(value) => update({ q3TimeInput: value })} /></div> : null}
              <label className="master-label">Runden<input type="number" min="0" value={row.qualifyingLaps} onChange={(event) => update({ qualifyingLaps: event.target.value })} className="form-control mt-1 min-h-11" /></label>
              <label className="master-label">Reifen<input value={row.tireCompound} onChange={(event) => update({ tireCompound: event.target.value })} className="form-control mt-1 min-h-11" /></label>
            </> : <div className="grid grid-cols-2 gap-2"><label className="master-label">Start<input type="number" min="1" value={row.startingPosition} onChange={(event) => update({ startingPosition: event.target.value })} className="form-control mt-1 min-h-11" /></label><label className="master-label">Runden<input type="number" min="0" value={row.lapsCompleted} onChange={(event) => update({ lapsCompleted: event.target.value })} className="form-control mt-1 min-h-11" /></label></div>}
            <PenaltyEditor row={row} imported={imported} onUpdate={update} />
            <label className="master-label">Notiz<textarea value={row.notes} onChange={(event) => update({ notes: event.target.value })} rows={2} className="form-control mt-1" /></label>
          </div>
        </details>
      </td>
      <td className="px-3 py-3">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => onMove(row.key, -1)}
            disabled={index === 0}
            aria-label="Fahrer nach oben"
            className="min-h-11 min-w-11 rounded-lg border border-slate-700 p-2 disabled:opacity-30"
          >
            <ArrowUp size={16} />
          </button>
          <button
            type="button"
            onClick={() => onMove(row.key, 1)}
            disabled={index === rowCount - 1}
            aria-label="Fahrer nach unten"
            className="min-h-11 min-w-11 rounded-lg border border-slate-700 p-2 disabled:opacity-30"
          >
            <ArrowDown size={16} />
          </button>
          <button
            type="button"
            onClick={() => onRemove(row.key)}
            disabled={rowCount === 1}
            aria-label="Fahrer entfernen"
            className="min-h-11 min-w-11 rounded-lg border border-red-500/30 p-2 text-red-300 disabled:opacity-30"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function AdvancedTiming({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="master-label">{label}<input value={value} onChange={(event) => onChange(event.target.value)} placeholder="1:21.456" className="form-control mt-1 min-h-11" /></label>;
}

const DesktopRow = memo(DesktopRowComponent);

function QualifyingMobileFields({
  row,
  format,
  onUpdate,
}: {
  row: RowState;
  format: QualifyingFormat | null;
  onUpdate: (patch: Partial<RowState>) => void;
}) {
  const field = (label: string, value: string, key: keyof RowState, type: "text" | "number" = "text") => (
    <label className="master-label">
      {label}
      <input
        type={type}
        min={type === "number" ? 0 : undefined}
        value={value}
        onChange={(event) => onUpdate({ [key]: event.target.value })}
        placeholder={type === "text" ? "1:21.456" : undefined}
        className="form-control mt-2 min-h-12"
      />
    </label>
  );
  return (
    <div className="space-y-3 rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
      <p className="text-xs font-bold uppercase tracking-wider text-blue-200">
        {format ? qualifyingFormatLabels[format] : "Qualifying-Format auswählen"}
      </p>
      {format === QualifyingFormat.Full ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {field("Q1-Zeit", row.q1TimeInput, "q1TimeInput")}
          {field("Q1-Runden", row.q1Laps, "q1Laps", "number")}
          {field("Q2-Zeit", row.q2TimeInput, "q2TimeInput")}
          {field("Q2-Runden", row.q2Laps, "q2Laps", "number")}
          {field("Q3-Zeit", row.q3TimeInput, "q3TimeInput")}
          {field("Q3-Runden", row.q3Laps, "q3Laps", "number")}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {field("Runden", row.qualifyingLaps, "qualifyingLaps", "number")}
        </div>
      )}
      <label className="master-label">
        Reifen (optional)
        <input value={row.tireCompound} onChange={(event) => onUpdate({ tireCompound: event.target.value })} className="form-control mt-2 min-h-12" />
      </label>
    </div>
  );
}

function MobileRowComponent(props: SharedRowProps) {
  const {
    row,
    index,
    rowCount,
    selectedDriverIds,
    data,
    session,
    qualifyingFormat,
    calculation,
    points,
    gapToPole,
    gridStart,
    imported,
    onUpdate,
    onSelectDriver,
    onMove,
    onRemove,
  } = props;
  const update = useCallback((patch: Partial<RowState>) => onUpdate(row.key, patch), [onUpdate, row.key]);
  const select = useCallback((driverId: number) => onSelectDriver(row.key, driverId), [onSelectDriver, row.key]);
  const team = data.teams.find(
    (candidate) =>
      candidate.id === Number(row.representedTeamId),
  );
  return (
    <article
      className={`overflow-hidden rounded-2xl border ${isGuestRow(row) ? "shadow-[inset_4px_0_0_#facc15]" : ""} ${
        row.status === ResultStatus.Dsq
          ? "border-red-500/35 bg-red-500/5"
          : row.status === ResultStatus.Dnf
            ? "border-orange-500/30 bg-orange-500/5"
            : row.status === ResultStatus.Dns
              ? "border-slate-700 bg-slate-800/30"
              : "border-slate-800 bg-slate-950/40"
      }`}
    >
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-lg bg-blue-500/15 px-3 py-2 font-mono font-bold text-blue-200">
            P{index + 1}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onMove(row.key, -1)}
              disabled={index === 0}
              aria-label="Fahrer nach oben"
              className="min-h-12 min-w-12 rounded-xl border border-slate-700 p-2 disabled:opacity-30"
            >
              <ArrowUp className="mx-auto" size={18} />
            </button>
            <button
              type="button"
              onClick={() => onMove(row.key, 1)}
              disabled={index === rowCount - 1}
              aria-label="Fahrer nach unten"
              className="min-h-12 min-w-12 rounded-xl border border-slate-700 p-2 disabled:opacity-30"
            >
              <ArrowDown className="mx-auto" size={18} />
            </button>
            <button
              type="button"
              onClick={() => onRemove(row.key)}
              disabled={rowCount === 1}
              aria-label="Fahrer entfernen"
              className="min-h-12 min-w-12 rounded-xl border border-red-500/30 p-2 text-red-200 disabled:opacity-30"
            >
              <Trash2 className="mx-auto" size={18} />
            </button>
          </div>
        </div>
        <DriverPicker
          row={row}
          selectedDriverIds={selectedDriverIds}
          data={data}
          onUpdate={update}
          onSelectDriver={select}
          compact
        />
        {(() => {
          const fromLeague = data.drivers.find((driver) => String(driver.id) === row.driverId)?.fromLeague;
          return fromLeague ? <span className="inline-block w-fit rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-200">aus {fromLeague}</span> : null;
        })()}
        {isGuestRow(row) ? <GuestHint row={row} /> : null}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="master-label">
            Status
            <select
              value={row.status}
              onChange={(event) =>
                update({
                  status: event.target.value as ResultStatus,
                })
              }
              className="form-control mt-1 min-h-11"
            >
              {Object.values(ResultStatus)
                .filter(
                  (status) => status !== ResultStatus.Retired,
                )
                .map((status) => (
                  <option key={status} value={status}>
                    {editorStatusLabel(session, status)}
                  </option>
                ))}
            </select>
          </label>
          <label className="master-label">
            {session === ResultSession.Qualifying ? "Rundenzeit" : "Zeit / Gap"}
            <input
              value={session === ResultSession.Qualifying ? row.qualifyingTimeInput : row.gapInput}
              onChange={(event) =>
                update(session === ResultSession.Qualifying ? { qualifyingTimeInput: event.target.value } : { gapInput: event.target.value })
              }
              placeholder={session === ResultSession.Qualifying ? "1:21.456" : index === 0 ? "Sieger" : "+4.321"}
              className="form-control mt-1 min-h-11"
            />
            {session === ResultSession.Qualifying && gapToPole ? (
              <span className={`mt-1 block font-mono text-xs normal-case tracking-normal ${gapToPole === "Pole" ? "font-bold text-violet-300" : gapToPole.startsWith("+") ? "text-slate-400" : "text-amber-300"}`}>{gapToPole.startsWith("+") || gapToPole === "Pole" ? `Abstand: ${gapToPole}` : gapToPole}</span>
            ) : null}
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-900/60 p-3 text-sm">
          <div>
            <p className="text-xs text-slate-500">Team</p>
            {!team && (row.driverId || isGuestRow(row)) ? <div className="mt-1"><MissingTeamSelect row={row} teams={data.teams} onUpdate={update} /></div> : <p className="mt-1 flex min-w-0 items-center gap-2 truncate text-white">{team ? <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="xs" /> : null}<span className="truncate">{team?.shortName ?? "–"}</span></p>}
          </div>
          <div>
            <p className="text-xs text-slate-500">Endposition</p>
            <p className="mt-1 font-mono font-bold text-blue-200">
              {calculation?.finalPosition
                ? `P${calculation.finalPosition}`
                : calculation?.effectiveStatus ?? "–"}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Punkte</p>
            <p className="mt-1 text-right font-mono font-bold text-white">
              {points}
            </p>
          </div>
        </div>
      </div>
      <div className="border-t border-slate-800 px-4 pt-3">
        {session === ResultSession.Qualifying
          ? <GridPenaltyBar row={row} position={calculation?.finalPosition ?? index + 1} gridStart={gridStart} onUpdate={update} />
          : <PenaltyQuickBar row={row} onUpdate={update} />}
      </div>
      <details className="border-t border-slate-800">
        <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-slate-300">
          Grund, Team & Details
        </summary>
        <div className="space-y-4 p-4 pt-1">
          <label className="master-label">
            Team
            <select
              value={row.representedTeamId}
              onChange={(event) =>
                update({
                  representedTeamId: event.target.value,
                })
              }
              className="form-control mt-2 min-h-12"
            >
              <option value="">Team wählen</option>
              <TeamOptions teams={data.teams} current={row.representedTeamId} />
            </select>
          </label>
          {session === ResultSession.Qualifying ? (
            <QualifyingMobileFields row={row} format={qualifyingFormat} onUpdate={update} />
          ) : <label className="master-label">
            Schnellste Runde
            <input
              value={row.fastestLapInput}
              onChange={(event) =>
                update({
                  fastestLapInput: event.target.value,
                })
              }
              placeholder="1:21.456"
              className="form-control mt-2 min-h-12"
            />
          </label>}
          {session !== ResultSession.Qualifying ? <div className="grid grid-cols-2 gap-3">
            <label className="master-label">
              Startposition
              <input
                type="number"
                min="1"
                value={row.startingPosition}
                onChange={(event) =>
                  update({
                    startingPosition: event.target.value,
                  })
                }
                className="form-control mt-2 min-h-12"
              />
            </label>
            <label className="master-label">
              Runden
              <input
                type="number"
                min="0"
                value={row.lapsCompleted}
                onChange={(event) =>
                  update({
                    lapsCompleted: event.target.value,
                  })
                }
                className="form-control mt-2 min-h-12"
              />
            </label>
          </div> : null}
          <PenaltyEditor
            row={row}
            imported={imported}
            onUpdate={update}
          />
          <label className="master-label">
            Notiz
            <textarea
              value={row.notes}
              onChange={(event) =>
                update({ notes: event.target.value })
              }
              rows={3}
              className="form-control mt-2"
            />
          </label>
        </div>
      </details>
    </article>
  );
}

const MobileRow = memo(MobileRowComponent);

function DeleteResultForm({
  raceId,
  leagueId,
  session,
  locked,
}: {
  raceId: number;
  leagueId: number;
  session: ResultSession;
  locked: boolean;
}) {
  const deleteAction = deleteResultsAction.bind(
    null,
    raceId,
    leagueId,
    session,
  );
  const [state, action, pending] = useActionState(
    deleteAction,
    initialSportsActionState,
  );
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (
          !window.confirm(
            "Diese komplette Ergebnis-Sitzung wirklich löschen?",
          )
        ) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-3 border-t border-slate-800 pt-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <ActionMessage state={state} />
      {locked ? (
        <label className="flex min-h-11 items-center gap-2 text-sm text-red-200">
          <input
            type="checkbox"
            name="confirmLockedEdit"
            className="h-5 w-5 accent-red-500"
          />
          Löschung trotz Sperre bestätigen
        </label>
      ) : null}
      <button
        disabled={pending}
        className="min-h-12 rounded-xl border border-red-500/40 px-5 py-3 text-sm font-semibold text-red-200"
      >
        {pending ? "Löscht…" : "Komplettes Ergebnis löschen"}
      </button>
    </form>
  );
}
