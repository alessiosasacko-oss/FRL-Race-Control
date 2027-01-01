import { driverNameSimilarity, looksLikeSameDriver } from "./name-similarity";

export type DuplicateCandidate = {
  id: number;
  name: string;
  number: number;
  userId: number | null;
  leagueId: number | null;
  active: boolean;
};

export type DuplicatePair<T extends DuplicateCandidate> = { keep: T; remove: T; similarity: number };

/** Numbers from 900 on are placeholders the season import gives to drivers it did not know. */
const isPlaceholderNumber = (number: number) => number >= 900;

/** Higher = more likely the "real" entry that should stay. */
function keepScore(driver: DuplicateCandidate): number {
  return (isPlaceholderNumber(driver.number) ? 0 : 8) + (driver.userId ? 4 : 0) + (driver.leagueId ? 2 : 0) + (driver.active ? 1 : 0);
}

/**
 * Pairs of drivers that are probably the same person, most similar first. In
 * each pair `keep` is the entry that looks real (own number, Discord account,
 * league) and `remove` the duplicate – a suggestion, the admin decides.
 */
export function findDuplicatePairs<T extends DuplicateCandidate>(drivers: readonly T[]): DuplicatePair<T>[] {
  const pairs: DuplicatePair<T>[] = [];
  drivers.forEach((driver, index) => {
    for (const other of drivers.slice(index + 1)) {
      if (!looksLikeSameDriver(driver.name, other.name)) continue;
      const [keep, remove] = keepScore(other) > keepScore(driver) || (keepScore(other) === keepScore(driver) && other.id < driver.id) ? [other, driver] : [driver, other];
      pairs.push({ keep, remove, similarity: driverNameSimilarity(driver.name, other.name) });
    }
  });
  return pairs.sort((left, right) => right.similarity - left.similarity || left.keep.name.localeCompare(right.keep.name, "de-DE"));
}
