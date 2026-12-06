import {
  AttendanceChangeSource,
  AttendanceStatus,
  ChampionshipAdjustmentTarget,
  ChampionshipAuditAction,
  DecisionOutcome,
  EvidenceType,
  GlobalWeekendStatus,
  NotificationPriority,
  NotificationType,
  PenaltyType,
  QualifyingFormat,
  ResultGraphicType,
  RaceSession,
  RaceStatus,
  ResultSession,
  ResultStatus,
  ResultGapMode,
  ResultPublicationStatus,
  PenaltyProposalStatus,
  ProposalKind,
  ProposalVoteChoice,
  Role,
  TicketAuditAction,
  TicketStatus,
} from "./enums";

export const attendanceStatusLabels: Record<AttendanceStatus, string> = {
  [AttendanceStatus.Registered]: "Angemeldet",
  [AttendanceStatus.Declined]: "Abgemeldet",
  [AttendanceStatus.NoResponse]: "Keine Antwort",
};

export const attendanceChangeSourceLabels: Record<
  AttendanceChangeSource,
  string
> = {
  [AttendanceChangeSource.Driver]: "Fahrer selbst",
  [AttendanceChangeSource.TeamPrincipal]: "Teamchef",
  [AttendanceChangeSource.Admin]: "Administration",
  [AttendanceChangeSource.Automation]: "Automation",
};

export const resultSessionLabels: Record<ResultSession, string> = {
  [ResultSession.Qualifying]: "Qualifying",
  [ResultSession.Race]: "Rennen",
  [ResultSession.Sprint]: "Sprint",
};

export const qualifyingFormatLabels: Record<QualifyingFormat, string> = {
  [QualifyingFormat.Full]: "Volles Qualifying – Q1, Q2 und Q3",
  [QualifyingFormat.Short]: "Kurzes Qualifying – eine Session",
};

export const resultGraphicTypeLabels: Record<ResultGraphicType, string> = {
  [ResultGraphicType.QualifyingClassification]: "Qualifying",
  [ResultGraphicType.RaceClassification]: "Rennergebnis",
  [ResultGraphicType.DriverChampionship]: "Fahrer-WM",
  [ResultGraphicType.ConstructorChampionship]: "TCWM",
};

export const resultGapModeLabels: Record<ResultGapMode, string> = {
  [ResultGapMode.ToLeader]: "Abstand zum Führenden",
  [ResultGapMode.ToPrevious]: "Abstand zum Vordermann",
};

export const resultPublicationStatusLabels: Record<
  ResultPublicationStatus,
  string
> = {
  [ResultPublicationStatus.Draft]: "Entwurf",
  [ResultPublicationStatus.Published]: "Veröffentlicht",
};

export const resultStatusLabels: Record<ResultStatus, string> = {
  [ResultStatus.Finished]: "Im Ziel",
  [ResultStatus.Dnf]: "DNF",
  [ResultStatus.Dns]: "DNS",
  [ResultStatus.Dsq]: "DSQ",
  [ResultStatus.Retired]: "Ausgeschieden",
};

export const championshipAdjustmentTargetLabels: Record<
  ChampionshipAdjustmentTarget,
  string
> = {
  [ChampionshipAdjustmentTarget.Driver]: "Fahrer",
  [ChampionshipAdjustmentTarget.Team]: "Team",
};

export const championshipAuditActionLabels: Record<
  ChampionshipAuditAction,
  string
> = {
  [ChampionshipAuditAction.AttendanceChanged]: "Rennanmeldung geändert",
  [ChampionshipAuditAction.ResultCreated]: "Ergebnis erstellt",
  [ChampionshipAuditAction.ResultUpdated]: "Ergebnis geändert",
  [ChampionshipAuditAction.ResultDeleted]: "Ergebnis gelöscht",
  [ChampionshipAuditAction.ScoringChanged]: "Punktesystem geändert",
  [ChampionshipAuditAction.AdjustmentCreated]: "Punkteanpassung erstellt",
  [ChampionshipAuditAction.ChampionshipRecalculated]:
    "Meisterschaft neu berechnet",
  [ChampionshipAuditAction.GlobalWeekendFinalized]:
    "Globales Rennwochenende finalisiert",
  [ChampionshipAuditAction.GlobalWeekendInvalidated]:
    "Globales Rennwochenende invalidiert",
  [ChampionshipAuditAction.GlobalStandingsRebuilt]:
    "Gesamt-Team-WM neu berechnet",
};

export const globalWeekendStatusLabels: Record<
  GlobalWeekendStatus,
  string
> = {
  [GlobalWeekendStatus.Pending]: "Noch keine Ergebnisse",
  [GlobalWeekendStatus.Finalized]: "Gezählt",
  [GlobalWeekendStatus.Invalidated]: "Neuprüfung erforderlich",
};

export const evidenceTypeLabels: Record<EvidenceType, string> = {
  [EvidenceType.Link]: "Link",
  [EvidenceType.Image]: "Bild",
  [EvidenceType.Video]: "Video",
  [EvidenceType.Document]: "Dokument",
};

export const roleLabels: Record<Role, string> = {
  [Role.SuperAdmin]: "Head of FRL Race Control",
  [Role.Admin]: "Inhaber",
  [Role.CoOwner]: "Co-Inhaber",
  [Role.TableEditor]: "Tabellen",
  [Role.FiaPresident]: "FIA-Präsident",
  [Role.Steward]: "Steward",
  [Role.TeamPrincipal]: "Teamchef",
  [Role.CoTeamPrincipal]: "Co-Teamchef",
  [Role.Driver]: "Fahrer",
};

export const ticketStatusLabels: Record<TicketStatus, string> = {
  [TicketStatus.Open]: "Offen",
  [TicketStatus.InReview]: "In Bearbeitung",
  [TicketStatus.Resolved]: "Erledigt",
};

export const penaltyTypeLabels: Record<PenaltyType, string> = {
  [PenaltyType.NoFurtherAction]: "Keine weitere Maßnahme",
  [PenaltyType.Warning]: "Verwarnung",
  [PenaltyType.Reprimand]: "Rüge",
  [PenaltyType.TimePenalty]: "Zeitstrafe",
  [PenaltyType.PenaltyPoints]: "Strafpunkte",
  [PenaltyType.GridPenalty]: "Startplatzstrafe",
  [PenaltyType.QualifyingBan]: "Q-Sperre",
  [PenaltyType.RaceBan]: "Rennsperre",
  [PenaltyType.SeasonBan]: "Saisonsperre",
  [PenaltyType.DriveThrough]: "Durchfahrtsstrafe",
  [PenaltyType.StopAndGo]: "Stop-and-Go-Strafe",
  [PenaltyType.Disqualification]: "Disqualifikation",
  [PenaltyType.PointsDeduction]: "Punktabzug",
};

export const decisionOutcomeLabels: Record<DecisionOutcome, string> = {
  [DecisionOutcome.NoFurtherInvestigation]: "Keine weitere Untersuchung",
  [DecisionOutcome.NoOffense]: "Kein Verstoß",
  [DecisionOutcome.Warning]: "Verwarnung",
  [DecisionOutcome.Penalty]: "Strafe",
  [DecisionOutcome.RacingIncident]: "Rennunfall",
  [DecisionOutcome.Inadmissible]: "Unzulässig",
  [DecisionOutcome.Withdrawn]: "Zurückgezogen",
};

export const penaltyProposalStatusLabels: Record<
  PenaltyProposalStatus,
  string
> = {
  [PenaltyProposalStatus.Open]: "Abstimmung läuft",
  [PenaltyProposalStatus.Closed]: "Abstimmung geschlossen",
  [PenaltyProposalStatus.Cancelled]: "Abstimmung abgebrochen",
  [PenaltyProposalStatus.AwaitingApproval]: "Abstimmung geschlossen",
  [PenaltyProposalStatus.Approved]: "Historisch genehmigt",
  [PenaltyProposalStatus.Rejected]: "Abgelehnt",
  [PenaltyProposalStatus.ChangesRequested]: "Abstimmung geschlossen",
};

export const proposalKindLabels: Record<ProposalKind, string> = {
  [ProposalKind.Penalty]: "Strafenvorschlag",
  [ProposalKind.General]: "Steward-Abstimmung",
};

export const proposalVoteChoiceLabels: Record<
  ProposalVoteChoice,
  string
> = {
  [ProposalVoteChoice.For]: "Dafür",
  [ProposalVoteChoice.Against]: "Dagegen",
  [ProposalVoteChoice.Abstain]: "Enthalten",
};

export const raceSessionLabels: Record<RaceSession, string> = {
  [RaceSession.Practice]: "Training",
  [RaceSession.Qualifying]: "Qualifying",
  [RaceSession.Sprint]: "Sprint",
  [RaceSession.Race]: "Rennen",
};

export const raceStatusLabels: Record<RaceStatus, string> = {
  [RaceStatus.Scheduled]: "Geplant",
  [RaceStatus.InProgress]: "Läuft",
  [RaceStatus.Completed]: "Abgeschlossen",
  [RaceStatus.Cancelled]: "Abgesagt",
};

export const notificationTypeLabels: Record<NotificationType, string> = {
  [NotificationType.System]: "System",
  [NotificationType.RaceReminder]: "Rennerinnerung",
  [NotificationType.Attendance]: "Rennanmeldung",
  [NotificationType.FiaTicket]: "FIA-Ticket erstellt",
  [NotificationType.FiaDecision]: "FIA-Entscheidung",
  [NotificationType.Championship]: "Meisterschaft",
  [NotificationType.Penalty]: "Strafe",
  [NotificationType.QualifyingBan]: "Qualifying-Sperre",
  [NotificationType.RaceBan]: "Rennsperre",
  [NotificationType.AttendanceOpen]: "Rennanmeldung geöffnet",
  [NotificationType.AttendanceClosingSoon]: "Anmeldeschluss naht",
  [NotificationType.AttendanceClosed]: "Rennanmeldung geschlossen",
  [NotificationType.RaceResult]: "Neues Rennergebnis",
  [NotificationType.ChampionshipUpdated]: "Meisterschaft aktualisiert",
  [NotificationType.NewSeason]: "Neue Saison",
  [NotificationType.NewRace]: "Neues Rennen",
  [NotificationType.AdminAnnouncement]: "Admin-Mitteilung",
};

export const notificationPriorityLabels: Record<
  NotificationPriority,
  string
> = {
  [NotificationPriority.Low]: "Niedrig",
  [NotificationPriority.Normal]: "Normal",
  [NotificationPriority.High]: "Hoch",
  [NotificationPriority.Urgent]: "Dringend",
};

export const ticketAuditActionLabels: Record<TicketAuditAction, string> = {
  [TicketAuditAction.Created]: "Ticket erstellt",
  [TicketAuditAction.StatusChanged]: "Status geändert",
  [TicketAuditAction.EvidenceAdded]: "Beweis hinzugefügt",
  [TicketAuditAction.EvidenceRemoved]: "Beweis entfernt",
  [TicketAuditAction.DiscussionMessageAdded]: "Kommentar hinzugefügt",
  [TicketAuditAction.VoteRecorded]: "Steward-Bewertung gespeichert",
  [TicketAuditAction.ProposalCreated]: "Strafenvorschlag erstellt",
  [TicketAuditAction.ProposalVoteRecorded]:
    "Vorschlagsstimme gespeichert",
  [TicketAuditAction.ProposalClosed]: "Abstimmung geschlossen",
  [TicketAuditAction.ProposalReviewed]:
    "Strafenvorschlag geprüft",
  [TicketAuditAction.DecisionPublished]: "Entscheidung veröffentlicht",
  [TicketAuditAction.Archived]: "Ticket archiviert",
  [TicketAuditAction.Restored]: "Ticket wiederhergestellt",
};
