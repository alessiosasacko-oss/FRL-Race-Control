// Where the globe lands: coordinates of the circuits (and a fallback per country).

type Location = { lat: number; lng: number };

const CIRCUITS: Array<{ match: RegExp; country: string; at: Location }> = [
  { match: /albert park|melbourne/i, country: "AU", at: { lat: -37.8497, lng: 144.968 } },
  { match: /silverstone/i, country: "GB", at: { lat: 52.0786, lng: -1.0169 } },
  { match: /lusail|losail/i, country: "QA", at: { lat: 25.49, lng: 51.4542 } },
  { match: /marina bay|singap/i, country: "SG", at: { lat: 1.2914, lng: 103.864 } },
  { match: /madring|madrid/i, country: "ES", at: { lat: 40.4635, lng: -3.6136 } },
  { match: /barcelona|catalunya/i, country: "ES", at: { lat: 41.57, lng: 2.2611 } },
  { match: /monza/i, country: "IT", at: { lat: 45.6156, lng: 9.2811 } },
  { match: /imola|enzo e dino/i, country: "IT", at: { lat: 44.3439, lng: 11.7167 } },
  { match: /miami/i, country: "US", at: { lat: 25.958, lng: -80.2389 } },
  { match: /americas|austin|cota/i, country: "US", at: { lat: 30.1328, lng: -97.6411 } },
  { match: /las vegas/i, country: "US", at: { lat: 36.1147, lng: -115.173 } },
  { match: /shanghai/i, country: "CN", at: { lat: 31.3389, lng: 121.22 } },
  { match: /suzuka/i, country: "JP", at: { lat: 34.8431, lng: 136.541 } },
  { match: /baku/i, country: "AZ", at: { lat: 40.3725, lng: 49.8533 } },
  { match: /villeneuve|montr[eé]al/i, country: "CA", at: { lat: 45.5, lng: -73.5228 } },
  { match: /yas marina|abu dhabi/i, country: "AE", at: { lat: 24.4672, lng: 54.6031 } },
  { match: /bahrain|sakhir/i, country: "BH", at: { lat: 26.0325, lng: 50.5106 } },
  { match: /jeddah|corniche/i, country: "SA", at: { lat: 21.6319, lng: 39.1044 } },
  { match: /monaco|monte carlo/i, country: "MC", at: { lat: 43.7347, lng: 7.4206 } },
  { match: /red bull ring|spielberg/i, country: "AT", at: { lat: 47.2197, lng: 14.7647 } },
  { match: /hungaroring|budapest/i, country: "HU", at: { lat: 47.5789, lng: 19.2486 } },
  { match: /\bspa\b|francorchamps/i, country: "BE", at: { lat: 50.4372, lng: 5.9714 } },
  { match: /zandvoort/i, country: "NL", at: { lat: 52.3888, lng: 4.5409 } },
  { match: /hermanos rodr|mexico/i, country: "MX", at: { lat: 19.4042, lng: -99.0907 } },
  { match: /interlagos|carlos pace|s[aã]o paulo/i, country: "BR", at: { lat: -23.7036, lng: -46.6997 } },
  { match: /paul ricard|castellet/i, country: "FR", at: { lat: 43.2506, lng: 5.7917 } },
  { match: /portim[aã]o|algarve/i, country: "PT", at: { lat: 37.227, lng: -8.6267 } },
];

/** Coordinates for a race: by circuit name first, then the first circuit of its country. */
export function circuitLocation(circuit: string | null | undefined, countryCode: string | null | undefined): Location | null {
  const text = circuit ?? "";
  const byName = text ? CIRCUITS.find((entry) => entry.match.test(text)) : undefined;
  if (byName) return byName.at;
  const code = countryCode?.toUpperCase();
  return CIRCUITS.find((entry) => entry.country === code)?.at ?? null;
}
