const POUNDS_PER_KILOGRAM = 2.2046226218;

export function toKilograms(weight: number, unit: "lb" | "kg") {
  const kilograms = unit === "kg" ? weight : weight / POUNDS_PER_KILOGRAM;
  return Math.round(kilograms * 1000) / 1000;
}

export function fromKilograms(weightKg: number, unit: "lb" | "kg") {
  const value = unit === "kg" ? weightKg : weightKg * POUNDS_PER_KILOGRAM;
  return Math.round(value * 10) / 10;
}

function loadStep(weight: number, unit: "lb" | "kg") {
  if (unit === "kg") return weight >= 40 ? 2.5 : 1;
  return weight >= 45 ? 5 : 2.5;
}

function steppedIncrease(weight: number, percent: number, step: number) {
  const raw = weight * percent;
  return Math.floor((raw + 1e-9) / step) * step;
}

export function suggestedLoad(last: number, unit: "lb" | "kg") {
  if (!Number.isFinite(last) || last <= 0) return null;
  const step = loadStep(last, unit);
  let lowAdd = steppedIncrease(last, 0.05, step);
  let highAdd = steppedIncrease(last, 0.1, step);
  if (highAdd === 0 && last * 0.1 >= step / 2) highAdd = step;
  if (lowAdd === 0 && last * 0.05 >= step / 2) lowAdd = step;
  if (highAdd < lowAdd) highAdd = lowAdd;
  if (highAdd <= 0) return null;
  const low = Math.round((last + lowAdd) * 1000) / 1000;
  const high = Math.round((last + highAdd) * 1000) / 1000;
  if (high <= last) return null;
  return { low: low > last ? low : high, high };
}

export function suggestedLoadLabel(last: number, unit: "lb" | "kg") {
  const next = suggestedLoad(last, unit);
  if (!next) return null;
  const low = formatLoad(next.low);
  const high = formatLoad(next.high);
  return low === high ? `Suggested ${low} ${unit}` : `Suggested ${low}–${high} ${unit}`;
}

function formatLoad(value: number) {
  return Number.isInteger(value) ? String(value) : String(value);
}
