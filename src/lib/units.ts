import { CatalogCategory, YieldLabel } from '../types';

export type UsUnit = 'oz' | 'lb' | 'fl oz' | 'gal';

function formatEsNumber(val: number, decimals = 2): string {
  const fixed = Number(val.toFixed(decimals));
  return fixed.toString().replace('.', ',');
}

export function formatWeightGrams(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    const roundedKg = Math.round(kg * 20) / 20; // nearest 0.05 kg for clean grocery reading
    return `~${formatEsNumber(roundedKg, 2)} kg`;
  }
  const roundedG = grams >= 100 ? Math.round(grams / 5) * 5 : Math.round(grams);
  return `~${roundedG} g`;
}

export function formatVolumeMl(ml: number): string {
  if (ml >= 1000) {
    const liters = ml / 1000;
    const roundedL = Math.round(liters * 20) / 20;
    return `~${formatEsNumber(roundedL, 2)} L`;
  }
  const roundedMl = ml >= 100 ? Math.round(ml / 5) * 5 : Math.round(ml);
  return `~${roundedMl} ml`;
}

export function convertUsUnit(
  amount: number,
  unit: UsUnit
): {
  exactMetric: string;
  practicalMetric: string;
  secondaryMetric?: string;
} {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { exactMetric: '0', practicalMetric: '0' };
  }

  switch (unit) {
    case 'oz': {
      const grams = amount * 28.3495;
      const kg = grams / 1000;
      return {
        exactMetric: `${Math.round(grams)} g`,
        practicalMetric: formatWeightGrams(grams),
        secondaryMetric: grams >= 500 ? `${formatEsNumber(kg, 2)} kg exactos` : undefined,
      };
    }
    case 'lb': {
      const grams = amount * 453.592;
      const kg = grams / 1000;
      return {
        exactMetric: `${formatEsNumber(kg, 2)} kg`,
        practicalMetric: formatWeightGrams(grams),
        secondaryMetric: `${Math.round(grams)} g`,
      };
    }
    case 'fl oz': {
      const ml = amount * 29.5735;
      const liters = ml / 1000;
      return {
        exactMetric: `${Math.round(ml)} ml`,
        practicalMetric: formatVolumeMl(ml),
        secondaryMetric: ml >= 500 ? `${formatEsNumber(liters, 2)} L exactos` : undefined,
      };
    }
    case 'gal': {
      const liters = amount * 3.78541;
      const ml = liters * 1000;
      return {
        exactMetric: `${formatEsNumber(liters, 2)} L`,
        practicalMetric: `~${formatEsNumber(Math.round(liters * 10) / 10, 1)} L`,
        secondaryMetric: `${Math.round(ml)} ml`,
      };
    }
  }
}

/**
 * Scans product name/description strings for US grocery measures (oz, lb, fl oz, galón / gallon)
 * and returns a crisp Spanish metric summary, e.g.:
 * - "32 oz (~905 g)"
 * - "3 lb (~1,35 kg)"
 * - "16.9 fl oz (~500 ml)"
 * - "1 galón (~3,8 L) / ½ galón (~1,9 L)"
 */
export function extractMetricEquivalent(
  ...texts: Array<string | undefined>
): string | null {
  const combined = texts.filter(Boolean).join(' · ');
  if (!combined.trim()) return null;

  const found: string[] = [];
  const seenKeys = new Set<string>();

  const addUnique = (key: string, label: string) => {
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      found.push(label);
    }
  };

  // 1. Check Gallon / Half Gallon patterns
  const hasHalfGallon = /(?:medio\s+gal[oó]n|half\s+gallon|1\/2\s*gal)/i.test(combined);
  const hasFullGallonWord = /(?<!medio\s)(?<!half\s)\b(?:gal[oó]n|gallon)\b/i.test(combined);

  const numericGalRegex = /(\d+(?:[.,]\d+)?)\s*(?:galones|gal[oó]n|gallons|gallon|gal)\b/gi;
  let match: RegExpExecArray | null;
  let matchedNumericGal = false;
  while ((match = numericGalRegex.exec(combined)) !== null) {
    const val = parseFloat(match[1].replace(',', '.'));
    if (val > 0) {
      matchedNumericGal = true;
      const { practicalMetric } = convertUsUnit(val, 'gal');
      addUnique(`gal-${val}`, `${match[1]} galón (${practicalMetric})`);
    }
  }

  if (!matchedNumericGal) {
    if (hasFullGallonWord && hasHalfGallon) {
      addUnique('gal-combo', '1 galón (~3,8 L) · ½ galón (~1,9 L)');
    } else if (hasHalfGallon) {
      addUnique('gal-half', '½ galón (~1,9 L)');
    } else if (hasFullGallonWord) {
      addUnique('gal-1', '1 galón (~3,8 L)');
    }
  }

  // 2. Check fl oz (fluid ounces) first so plain oz doesn't double-match it
  const flOzRegex = /(\d+(?:[.,]\d+)?)\s*fl\.?\s*oz\b/gi;
  while ((match = flOzRegex.exec(combined)) !== null) {
    const val = parseFloat(match[1].replace(',', '.'));
    if (val > 0) {
      const { practicalMetric } = convertUsUnit(val, 'fl oz');
      addUnique(`floz-${val}`, `${match[1]} fl oz (${practicalMetric})`);
    }
  }

  // 3. Check lb / lbs / libras
  const lbRegex = /(\d+(?:[.,]\d+)?)\s*(?:lbs?\.?|libras?)\b/gi;
  while ((match = lbRegex.exec(combined)) !== null) {
    const val = parseFloat(match[1].replace(',', '.'));
    if (val > 0) {
      const { practicalMetric } = convertUsUnit(val, 'lb');
      addUnique(`lb-${val}`, `${match[1]} lb (${practicalMetric})`);
    }
  }

  // 4. Check oz (weight ounces, excluding fl oz)
  const ozRegex = /(?<!fl\.?\s)(\d+(?:[.,]\d+)?)\s*oz\b/gi;
  while ((match = ozRegex.exec(combined)) !== null) {
    // Double-check preceding characters in case lookbehind didn't cover variable spacing
    const before = combined.slice(Math.max(0, match.index - 6), match.index).toLowerCase();
    if (before.includes('fl')) continue;
    const val = parseFloat(match[1].replace(',', '.'));
    if (val > 0) {
      const { practicalMetric } = convertUsUnit(val, 'oz');
      addUnique(`oz-${val}`, `${match[1]} oz (${practicalMetric})`);
    }
  }

  if (found.length === 0) return null;
  return found.slice(0, 2).join(' · ');
}

/**
 * Infers a clear portions/yield label when an older saved item does not yet have one explicitly set.
 */
export function inferYieldLabel(item: {
  yieldLabel?: YieldLabel;
  category?: CatalogCategory;
  servings?: number;
  nameEs?: string;
  nameEn?: string;
  unitNote?: string;
}): YieldLabel {
  if (item.yieldLabel) return item.yieldLabel;

  const text = `${item.nameEs || ''} ${item.nameEn || ''} ${item.unitNote || ''}`.toLowerCase();

  if (
    item.category === 'Desayunos' ||
    item.category === 'Mochila Parques' ||
    /maple|huevo|egg|pan de molde|bread|leche|milk|cereal|caf[eé]|coffee|pack|botellas|granola|snacks|trail mix|queso crema|pavo|jam[oó]n|fruta|grapes|uvas|manzana|apple/.test(
      text
    )
  ) {
    return 'Rinde varios días / desayunos';
  }

  if (
    item.category === 'Viandas Individuales' ||
    item.servings === 1 ||
    /\b(12|13)\s*oz\b|wrap|individual|bowl/.test(text)
  ) {
    return '1 porción (Individual)';
  }

  if (
    /\b(16|18|20)\s*oz\b/.test(text) ||
    item.servings === 2 ||
    item.servings === 3
  ) {
    if (/\b32\s*oz\b|\b36\s*oz\b|rostizado|rotisserie|combo|ensalada|salad|garlic bread|pan con ajo/.test(text)) {
      return 'Rinde 4 porciones (Familiar)';
    }
    return '2 a 3 porciones';
  }

  return 'Rinde 4 porciones (Familiar)';
}

export function getYieldBadgeStyle(label: YieldLabel): {
  container: string;
  shortHint: string;
} {
  switch (label) {
    case '1 porción (Individual)':
      return {
        container: 'text-amber-900 bg-amber-50 border-amber-200',
        shortHint: 'Individual',
      };
    case '2 a 3 porciones':
      return {
        container: 'text-indigo-900 bg-indigo-50 border-indigo-200',
        shortHint: '2-3 pers.',
      };
    case 'Rinde 4 porciones (Familiar)':
      return {
        container: 'text-emerald-900 bg-emerald-50 border-emerald-200',
        shortHint: 'Familiar (4)',
      };
    case 'Rinde varios días / desayunos':
      return {
        container: 'text-sky-900 bg-sky-50 border-sky-200',
        shortHint: 'Varios días',
      };
  }
}
