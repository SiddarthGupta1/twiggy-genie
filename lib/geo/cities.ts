export type City = {
  name: string;
  /** Mean position of the city's restaurants. Used when a user has no exact address. */
  lat: number;
  lng: number;
  aliases: readonly string[];
};

export const CITIES: readonly City[] = [
  { name: "Bengaluru", lat: 12.968, lng: 77.5871, aliases: ["bangalore"] },
  { name: "Mumbai", lat: 19.059, lng: 72.8782, aliases: ["bombay"] },
  { name: "Delhi", lat: 28.6225, lng: 77.2146, aliases: ["new delhi"] },
  { name: "Hyderabad", lat: 17.3892, lng: 78.4804, aliases: [] },
  { name: "Pune", lat: 18.5116, lng: 73.8745, aliases: [] },
  { name: "Chennai", lat: 13.0689, lng: 80.2747, aliases: ["madras"] },
];

export function findCity(input: string): City | undefined {
  const key = input.trim().toLowerCase();
  return CITIES.find((c) => c.name.toLowerCase() === key || c.aliases.includes(key));
}
