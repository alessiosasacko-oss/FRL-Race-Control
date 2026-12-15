/** Shapes a team's live bookings for the finance pages (pure, testable). One account per team – no split by league. */

export type TeamBooking = {
  id: number;
  amount: number;
  type: string;
  description: string;
  createdAt: string;
  race: { id: number; name: string; round: number; scheduledAt: string } | null;
  driver: string | null;
};

export type RaceGroup = {
  raceId: number | null;
  title: string;
  date: string | null;
  net: number;
  bookings: TeamBooking[];
};

export type DamageSummary = {
  count: number;
  total: number;
  /** Most expensive single damage */
  worst: TeamBooking | null;
  byDriver: Array<{ driver: string; count: number; total: number }>;
  list: TeamBooking[];
};

export type TeamFinanceView = {
  start: number;
  income: number;
  expenses: number;
  categories: Array<{ type: string; total: number; count: number }>;
  races: RaceGroup[];
  damages: DamageSummary;
  /** Balance after each race, oldest first (first point = start). */
  curve: Array<{ label: string; value: number }>;
};

const START = "START_BALANCE";
const DAMAGE = "DAMAGE_FEE";

const byTime = (a: TeamBooking, b: TeamBooking) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id;

export function buildTeamFinanceView(bookings: readonly TeamBooking[]): TeamFinanceView {
  const sorted = [...bookings].sort(byTime);
  const start = sorted.filter((booking) => booking.type === START).reduce((sum, booking) => sum + booking.amount, 0);
  const running = sorted.filter((booking) => booking.type !== START);

  let income = 0;
  let expenses = 0;
  const categories = new Map<string, { type: string; total: number; count: number }>();
  for (const booking of running) {
    if (booking.amount >= 0) income += booking.amount;
    else expenses += booking.amount;
    const entry = categories.get(booking.type) ?? { type: booking.type, total: 0, count: 0 };
    entry.total += booking.amount;
    entry.count += 1;
    categories.set(booking.type, entry);
  }

  // Group by race; bookings without a race (transfers, sponsors, manual) get their own group.
  const groups = new Map<string, RaceGroup>();
  for (const booking of running) {
    const key = booking.race ? `r${booking.race.id}` : "none";
    const group = groups.get(key) ?? {
      raceId: booking.race?.id ?? null,
      title: booking.race ? booking.race.name : "Ohne Rennbezug",
      date: booking.race?.scheduledAt ?? null,
      net: 0,
      bookings: [],
    };
    group.net += booking.amount;
    group.bookings.push(booking);
    groups.set(key, group);
  }
  const races = [...groups.values()].sort((a, b) => {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return b.date.localeCompare(a.date);
  });
  for (const group of races) group.bookings.sort((a, b) => a.amount - b.amount);

  // Balance after each race: everything booked up to that race's last booking.
  const raceGroups = races.filter((group) => group.raceId !== null).reverse();
  const curve = [{ label: "Start", value: start }];
  for (const group of raceGroups) {
    const last = group.bookings.reduce((latest, booking) => (byTime(booking, latest) > 0 ? booking : latest));
    const value = start + running.filter((booking) => byTime(booking, last) <= 0).reduce((sum, booking) => sum + booking.amount, 0);
    curve.push({ label: group.title, value });
  }

  const damageList = running.filter((booking) => booking.type === DAMAGE).sort((a, b) => (b.race?.scheduledAt ?? b.createdAt).localeCompare(a.race?.scheduledAt ?? a.createdAt));
  const drivers = new Map<string, { driver: string; count: number; total: number }>();
  for (const damage of damageList) {
    const name = damage.driver ?? "Ohne Fahrer";
    const entry = drivers.get(name) ?? { driver: name, count: 0, total: 0 };
    entry.count += 1;
    entry.total += damage.amount;
    drivers.set(name, entry);
  }

  return {
    start,
    income,
    expenses,
    categories: [...categories.values()].sort((a, b) => a.total - b.total),
    races,
    damages: {
      count: damageList.length,
      total: damageList.reduce((sum, damage) => sum + damage.amount, 0),
      worst: damageList.reduce<TeamBooking | null>((worst, damage) => (!worst || damage.amount < worst.amount ? damage : worst), null),
      byDriver: [...drivers.values()].sort((a, b) => a.total - b.total),
      list: damageList,
    },
    curve,
  };
}

/** Points of a simple line chart, scaled into a width × height box. */
export function chartPoints(values: readonly number[], width: number, height: number, pad = 10): Array<{ x: number; y: number }> {
  if (values.length === 0) return [];
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  return values.map((value, index) => ({
    x: values.length === 1 ? width / 2 : pad + (index * (width - pad * 2)) / (values.length - 1),
    y: pad + ((max - value) * (height - pad * 2)) / span,
  }));
}
