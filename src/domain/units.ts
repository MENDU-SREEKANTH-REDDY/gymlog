import { WeightUnit } from '../types/models';

export const KG_TO_LB = 2.2046226218;

export function kgToDisplayWeight(weightKg: number, unit: WeightUnit): number {
  if (!Number.isFinite(weightKg)) return 0;
  if (unit === 'kg') {
    return roundToStep(weightKg, 0.25);
  }
  return roundToStep(weightKg * KG_TO_LB, 0.5);
}

export function displayWeightToKg(value: number, unit: WeightUnit): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (unit === 'kg') {
    return roundToDecimals(value, 3);
  }
  return roundToDecimals(value / KG_TO_LB, 3);
}

export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || step <= 0) return value;
  return Math.round(value / step) * step;
}

export function roundToDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function formatWeightNumber(weightKg: number | null | undefined, unit: WeightUnit): string {
  if (weightKg === null || weightKg === undefined || !Number.isFinite(weightKg)) {
    return '—';
  }
  const display = kgToDisplayWeight(weightKg, unit);
  if (Math.abs(display - Math.round(display)) < 0.01) {
    return String(Math.round(display));
  }
  if (Math.abs(display * 10 - Math.round(display * 10)) < 0.01) {
    return display.toFixed(1);
  }
  return display.toFixed(2);
}

export function formatWeight(weightKg: number | null | undefined, unit: WeightUnit): string {
  const num = formatWeightNumber(weightKg, unit);
  return num === '—' ? '—' : `${num} ${unit}`;
}

export function formatVolume(volumeKg: number, unit: WeightUnit): string {
  if (!Number.isFinite(volumeKg) || volumeKg <= 0) return `0 ${unit}`;
  const value = unit === 'kg' ? volumeKg : volumeKg * KG_TO_LB;
  if (value >= 10000) {
    return `${(value / 1000).toFixed(1)}k ${unit}`;
  }
  return `${Math.round(value).toLocaleString()} ${unit}`;
}

export function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  if (!/^\d*\.?\d+$/.test(cleaned) && !/^\d+\.$/.test(cleaned)) {
    return null;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function parseIntInput(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (!/^\d+$/.test(cleaned)) return null;
  const num = parseInt(cleaned, 10);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function parseRpeInput(raw: string): number | null {
  const num = parseDecimalInput(raw);
  if (num === null) return null;
  if (num < 1 || num > 10) return null;
  return roundToStep(num, 0.5);
}
