import React, { useMemo, useState } from 'react';
import {
  Backpack,
  CalendarRange,
  Check,
  Coffee,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Utensils,
  X,
  Info,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import {
  aggregateBlockItems,
  formatUsd,
  getEffectivePrice,
  round2,
} from '../lib/calculations';
import {
  extractMetricEquivalent,
  getYieldBadgeStyle,
  inferYieldLabel,
} from '../lib/units';
import { PARK_RULES_SUMMARY } from '../data/initialData';
import {
  CatalogItem,
  DayPlan,
  MealMoment,
  ParkDestination,
  ShoppingBlock,
} from '../types';

function formatBlockDayRange(block: ShoppingBlock): {
  dayCount: number;
  rangeLabel: string;
  shortHeadline: string;
} {
  const dayCount = block.days.length;
  const firstDay = block.days[0]?.label;
  const lastDay = block.days[dayCount - 1]?.label;
  const rangeLabel =
    dayCount === 0
      ? 'Sin días cargados'
      : dayCount === 1
        ? firstDay || '1 día'
        : `${firstDay} a ${lastDay}`;
  const shortHeadline =
    dayCount === 1
      ? `Estimado para este bloque de 1 día (${rangeLabel})`
      : `Estimado para este bloque de ${dayCount} días (${rangeLabel})`;
  return { dayCount, rangeLabel, shortHeadline };
}

const KITCHEN_IMG = '/src/assets/images/orlando_kitchen_spread_1795791520166.jpg';
const PARK_IMG = '/src/assets/images/park_backpack_snacks_1795791521208.jpg';

const MOMENT_META: Record<
  MealMoment,
  { label: string; hint: string; icon: React.FC<{ className?: string }> }
> = {
  breakfast: {
    label: 'Desayuno en el depto',
    hint: 'Rápido antes de salir: cafetera, tostador y hornallas',
    icon: Coffee,
  },
  parkSnacks: {
    label: 'Mochila para parques',
    hint: 'Livianos y sin peso extra según reglas de cada parque',
    icon: Backpack,
  },
  dinner: {
    label: 'Cena en el depto',
    hint: 'Platos rendidores para 4 cuidando la opción sin carne roja de Lorena',
    icon: Utensils,
  },
};

const PARK_OPTIONS: ParkDestination[] = ['Disney', 'Universal', 'Libre / Compras'];

interface PlannerViewProps {
  onGoToShopping: () => void;
}

export const PlannerView: React.FC<PlannerViewProps> = ({ onGoToShopping }) => {
  const {
    blocks,
    catalog,
    activeBlockId,
    setActiveBlockId,
    activeMember,
    addBlock,
    deleteBlock,
    updateDayPark,
    addMealToDay,
    removeMealFromDay,
    updateMealQty,
    pushBlockToShoppingList,
    applyParkComboToDay,
  } = useAppStore();

  const activeBlock = useMemo(
    () => blocks.find((b) => b.id === activeBlockId) || blocks[0],
    [blocks, activeBlockId]
  );

  const [selectedDayId, setSelectedDayId] = useState<string>(
    activeBlock?.days[0]?.id || ''
  );
  const [kitchenImgError, setKitchenImgError] = useState(false);
  const [parkImgError, setParkImgError] = useState(false);

  // Picker modal state
  const [pickerState, setPickerState] = useState<{
    dayId: string;
    moment: MealMoment;
  } | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerLorenaOnly, setPickerLorenaOnly] = useState(false);

  // New block modal state
  const [newBlockOpen, setNewBlockOpen] = useState(false);
  const [newBlockName, setNewBlockName] = useState('');
  const [newBlockSubtitle, setNewBlockSubtitle] = useState('');
  const [newBlockDays, setNewBlockDays] = useState(4);

  const activeDay: DayPlan | undefined = useMemo(() => {
    if (!activeBlock) return undefined;
    return (
      activeBlock.days.find((d) => d.id === selectedDayId) || activeBlock.days[0]
    );
  }, [activeBlock, selectedDayId]);

  const blockStats = useMemo(() => {
    if (!activeBlock) {
      return {
        estimatedTotalUsd: 0,
        perPersonUsd: 0,
        totalUnits: 0,
        consolidatedItems: [],
      };
    }
    return aggregateBlockItems(activeBlock, activeMember);
  }, [activeBlock, activeMember]);

  const activeBlockRange = useMemo(() => {
    if (!activeBlock) {
      return {
        dayCount: 0,
        rangeLabel: 'Sin días',
        shortHeadline: 'Estimado para este bloque',
      };
    }
    return formatBlockDayRange(activeBlock);
  }, [activeBlock]);

  const allBlocksSummary = useMemo(() => {
    const breakdown = blocks.map((block) => {
      const stats = aggregateBlockItems(block, activeMember);
      const range = formatBlockDayRange(block);
      return {
        id: block.id,
        name: block.name,
        firstDayId: block.days[0]?.id || '',
        dayCount: range.dayCount,
        rangeLabel: range.rangeLabel,
        estimatedTotalUsd: stats.estimatedTotalUsd,
        perPersonUsd: stats.perPersonUsd,
        totalUnits: stats.totalUnits,
      };
    });

    const totalDays = breakdown.reduce((acc, b) => acc + b.dayCount, 0);
    const tripTotalUsd = round2(
      breakdown.reduce((acc, b) => acc + b.estimatedTotalUsd, 0)
    );
    const tripPerPersonUsd = round2(tripTotalUsd / 4);
    const tripTotalUnits = breakdown.reduce((acc, b) => acc + b.totalUnits, 0);

    return {
      totalBlocks: blocks.length,
      totalDays,
      tripTotalUsd,
      tripPerPersonUsd,
      tripTotalUnits,
      breakdown,
    };
  }, [blocks, activeMember]);

  // Smart Lorena check for the active day's dinner
  const dinnerNeedsLorenaOption = useMemo(() => {
    if (!activeDay || activeDay.dinner.length === 0) return false;
    const hasRedMeat = activeDay.dinner.some((m) => !m.lorenaSafe);
    if (!hasRedMeat) return false;
    const hasLorenaMain = activeDay.dinner.some(
      (m) =>
        m.lorenaSafe &&
        m.catalogItemId !== 'cat-garlic-bread' &&
        m.catalogItemId !== 'cat-mac-cheese'
    );
    return !hasLorenaMain;
  }, [activeDay]);

  const lorenaQuickPicks = useMemo(
    () =>
      catalog.filter((c) =>
        ['cat-lemon-orzo', 'cat-pesto-farfalle', 'cat-caesar-wrap', 'cat-caesar-kit'].includes(
          c.id
        )
      ),
    [catalog]
  );

  // Smart companion suggestions based on what's in dinner
  const dinnerCompanionSuggestions = useMemo(() => {
    if (!activeDay) return [];
    const existingIds = new Set(activeDay.dinner.map((m) => m.catalogItemId));
    const suggestedIds = new Set<string>();
    for (const meal of activeDay.dinner) {
      const cat = catalog.find((c) => c.id === meal.catalogItemId);
      cat?.suggestedCompanionIds?.forEach((cid) => {
        if (!existingIds.has(cid)) suggestedIds.add(cid);
      });
    }
    return catalog.filter((c) => suggestedIds.has(c.id)).slice(0, 3);
  }, [activeDay, catalog]);

  const filteredPickerItems = useMemo(() => {
    if (!pickerState) return [];
    const q = pickerSearch.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (pickerLorenaOnly && !item.lorenaSafe) return false;
        if (q) {
          return (
            item.nameEs.toLowerCase().includes(q) ||
            item.nameEn.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
          );
        }
        if (pickerState.moment === 'breakfast') {
          return item.category === 'Desayunos';
        }
        if (pickerState.moment === 'parkSnacks') {
          return item.category === 'Mochila Parques';
        }
        return (
          item.category === 'Cenas Compartidas' ||
          item.category === 'Carnes Rojas Grupo' ||
          item.category === 'Viandas Individuales' ||
          item.category === 'Ensaladas / Opciones Rápidas Lorena'
        );
      })
      .sort((a, b) => Number(b.lorenaSafe) - Number(a.lorenaSafe));
  }, [catalog, pickerLorenaOnly, pickerSearch, pickerState]);

  const handleQuickAddCatalog = (
    dayId: string,
    moment: MealMoment,
    item: CatalogItem
  ) => {
    if (!activeBlock) return;
    addMealToDay(activeBlock.id, dayId, moment, {
      catalogItemId: item.id,
      nameEs: item.nameEs,
      nameEn: item.nameEn,
      priceUsd: getEffectivePrice(item),
      qty: 1,
      sector: item.sector,
      lorenaSafe: item.lorenaSafe,
      storage: item.storage,
      prep: item.prep,
      unitNote: item.unitNote,
      yieldLabel: inferYieldLabel(item),
    });
  };

  const handleCreateBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockName.trim()) return;
    addBlock(newBlockName, newBlockSubtitle, newBlockDays);
    setNewBlockName('');
    setNewBlockSubtitle('');
    setNewBlockDays(4);
    setNewBlockOpen(false);
  };

  const handlePushBlock = () => {
    if (!activeBlock) return;
    const count = pushBlockToShoppingList(activeBlock.id);
    if (count > 0) {
      onGoToShopping();
    }
  };

  if (!activeBlock) return null;

  return (
    <div className="space-y-6">
      {/* Hero Split Banner: Editorial Florida Kitchen + Block Summary */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-slate-500">
              Celia, Máximo, Renato y Lorena · Celebration Suites, Kissimmee · 19 al 29 Ene 2027 (11 días con cocina · Salida a Miami Sáb 30)
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Súper &amp; Morfi Disney
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
              Planificá las compras de Walmart en 3 bloques para los 11 días (heladera con freezer, microondas, hornallas, cafetera y tostador), sin ir todos los días en Uber y sin dejar sobras al salir temprano a Miami el sábado 30.
            </p>
          </div>

          {/* Active block 3-metric inline summary strip with explicit day range */}
          <div className="pt-4 border-t border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-semibold text-slate-900">
                {activeBlockRange.shortHeadline}
              </p>
              <span className="text-xs font-medium text-[#0057B8]">
                {activeBlock.name}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  Total de este bloque ({activeBlockRange.dayCount}{' '}
                  {activeBlockRange.dayCount === 1 ? 'día' : 'días'})
                </p>
                <p className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-slate-900 mt-0.5">
                  {formatUsd(blockStats.estimatedTotalUsd)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Por persona (25%)</p>
                <p className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#0057B8] mt-0.5">
                  {formatUsd(blockStats.perPersonUsd)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Productos del bloque</p>
                <p className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-slate-900 mt-0.5">
                  {blockStats.totalUnits}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handlePushBlock}
              disabled={blockStats.consolidatedItems.length === 0}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              Enviar compras del bloque al Súper
            </button>
            <button
              type="button"
              onClick={() => setNewBlockOpen(true)}
              className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nuevo bloque
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[200px] lg:min-h-full bg-slate-100">
          {!kitchenImgError ? (
            <img
              src={KITCHEN_IMG}
              alt="Mesada luminosa de departamento en Orlando con pollo rostizado, ensalada Caesar, fruta fresca y botellas reutilizables"
              referrerPolicy="no-referrer"
              onError={() => setKitchenImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-sky-50 to-slate-100 flex flex-col items-center justify-center p-6 text-center">
              <Utensils className="w-8 h-8 text-[#0057B8] mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                Cocina lista en Celebration Suites
              </p>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent p-4">
            <p className="text-xs font-medium text-white/95">
              Perfil grupo: Lorena (sin carne roja ni pescado) · Celia, Máximo y Renato (todo)
            </p>
          </div>
        </div>
      </section>

      {/* Separate Trip-Wide Summary Across All Loaded Blocks */}
      <section
        aria-label="Resumen total del viaje completo"
        className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 text-sky-300 flex items-center justify-center shrink-0">
              <CalendarRange className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
                Total estimado del viaje completo (todos los bloques)
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Estadía Celebration Suites (Mar 19 al Vie 29 Ene 2027 · salida a Miami Sáb 30) · Suma de{' '}
                {allBlocksSummary.totalBlocks}{' '}
                {allBlocksSummary.totalBlocks === 1
                  ? 'bloque cargado'
                  : 'bloques cargados'}{' '}
                · {allBlocksSummary.totalDays}{' '}
                {allBlocksSummary.totalDays === 1 ? 'día' : 'días'} en total · División 25% cada uno (4 personas)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-3 md:pt-0 border-t md:border-t-0 border-white/10 shrink-0">
            <div>
              <p className="text-xs text-slate-400">Total general</p>
              <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-white mt-0.5">
                {formatUsd(allBlocksSummary.tripTotalUsd)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Por persona (25%)</p>
              <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-sky-300 mt-0.5">
                {formatUsd(allBlocksSummary.tripPerPersonUsd)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Productos</p>
              <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-white mt-0.5">
                {allBlocksSummary.tripTotalUnits}
              </p>
            </div>
          </div>
        </div>

        {/* Per-block breakdown so active block vs full trip is never confused */}
        <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {allBlocksSummary.breakdown.map((b) => {
            const isCurrent = b.id === activeBlock.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setActiveBlockId(b.id);
                  setSelectedDayId(b.firstDayId);
                }}
                className={`min-h-[44px] text-left px-3.5 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                  isCurrent
                    ? 'bg-white/15 border-sky-400/60 text-white'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">
                    {b.name}
                    {isCurrent && (
                      <span className="ml-1.5 text-[11px] font-medium text-sky-300">
                        · Viendo ahora
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-300 truncate mt-0.5">
                    {b.dayCount} {b.dayCount === 1 ? 'día' : 'días'} ({b.rangeLabel}) ·{' '}
                    {formatUsd(b.perPersonUsd)} c/u
                  </p>
                </div>
                <span className="font-mono tabular-nums text-sm font-bold text-white shrink-0">
                  {formatUsd(b.estimatedTotalUsd)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Block Switcher */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div
          role="tablist"
          aria-label="Bloques de compra"
          className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full"
        >
          {blocks.map((block) => {
            const isSelected = block.id === activeBlock.id;
            return (
              <button
                key={block.id}
                role="tab"
                aria-selected={isSelected}
                type="button"
                onClick={() => {
                  setActiveBlockId(block.id);
                  setSelectedDayId(block.days[0]?.id || '');
                }}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {block.name}
              </button>
            );
          })}
        </div>

        {blocks.length > 1 && (
          <button
            type="button"
            onClick={() => deleteBlock(activeBlock.id)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Eliminar bloque
          </button>
        )}
      </div>

      {/* Main Workspace: Day Selector + 3 Meal Moments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Horizontal Day Scroller */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {activeBlock.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bloque de {activeBlockRange.dayCount}{' '}
                  {activeBlockRange.dayCount === 1 ? 'día' : 'días'} ({activeBlockRange.rangeLabel})
                  {activeBlock.subtitle ? ` · ${activeBlock.subtitle}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
                {activeBlock.days.map((day) => {
                  const selected = activeDay?.id === day.id;
                  const count =
                    day.breakfast.length + day.parkSnacks.length + day.dinner.length;
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() => setSelectedDayId(day.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                        selected
                          ? 'bg-[#0057B8] text-white border-[#0057B8]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {day.label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Day Park Selector */}
            {activeDay && (
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs font-medium text-slate-600">
                  Destino de {activeDay.label}:
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
                  {PARK_OPTIONS.map((park) => {
                    const isActive = activeDay.park === park;
                    return (
                      <button
                        key={park}
                        type="button"
                        onClick={() => updateDayPark(activeBlock.id, activeDay.id, park)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {park}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Dynamic Park Policy Reminder */}
            {activeDay && activeDay.park !== 'Libre / Compras' && (
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-amber-700 shrink-0" />
                    {PARK_RULES_SUMMARY[activeDay.park].title}
                  </p>
                  <p className="text-xs text-amber-900/90 leading-relaxed">
                    {PARK_RULES_SUMMARY[activeDay.park].allowed}{' '}
                    {PARK_RULES_SUMMARY[activeDay.park].tip}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    applyParkComboToDay(activeBlock.id, activeDay.id, activeDay.park)
                  }
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-900 text-white text-xs font-semibold hover:bg-amber-950 transition-colors whitespace-nowrap shrink-0"
                >
                  Cargar combo mochila {activeDay.park}
                </button>
              </div>
            )}
          </div>

          {/* Three Meal Moments for the Selected Day */}
          {activeDay &&
            (['breakfast', 'parkSnacks', 'dinner'] as MealMoment[]).map((moment) => {
              const meta = MOMENT_META[moment];
              const Icon = meta.icon;
              const items = activeDay[moment];
              const momentTotal = items.reduce(
                (acc, item) => acc + item.priceUsd * item.qty,
                0
              );

              return (
                <section
                  key={moment}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {meta.label}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">{meta.hint}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {momentTotal > 0 && (
                        <span className="font-mono tabular-nums text-sm font-semibold text-slate-700">
                          {formatUsd(momentTotal)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPickerSearch('');
                          setPickerLorenaOnly(false);
                          setPickerState({ dayId: activeDay.id, moment });
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        Sumar
                      </button>
                    </div>
                  </div>

                  {items.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 border-t border-slate-100">
                      Sin ítems todavía para {activeDay.label} (si ya compraste stock en otro día de este bloque, no hace falta repetirlo).
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                      {items.map((meal) => {
                        const mealMetric = extractMetricEquivalent(
                          meal.nameEn,
                          meal.nameEs,
                          meal.unitNote
                        );
                        const mealYield = inferYieldLabel(meal);
                        const yieldStyle = getYieldBadgeStyle(mealYield);
                        const isSinglePortionDinner =
                          moment === 'dinner' &&
                          mealYield === '1 porción (Individual)' &&
                          meal.qty === 1 &&
                          !items.some(
                            (other) =>
                              other.id !== meal.id &&
                              inferYieldLabel(other) === 'Rinde 4 porciones (Familiar)'
                          );

                        return (
                          <li key={meal.id} className="py-3 space-y-2">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 leading-snug">
                                  {meal.nameEs}
                                </p>
                                <p className="text-xs font-medium text-[#0057B8] mt-0.5">
                                  {meal.nameEn}
                                </p>
                                <div className="flex items-center gap-2 flex-wrap mt-1">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${yieldStyle.container}`}
                                  >
                                    {mealYield}
                                  </span>
                                  {mealMetric && (
                                    <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-700">
                                      {mealMetric}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-500 mt-1">
                                  {meal.storage} · {meal.prep} ·{' '}
                                  <span
                                    className={
                                      meal.lorenaSafe
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-amber-800 font-medium'
                                    }
                                  >
                                    {meal.lorenaSafe
                                      ? 'Apto Lorena'
                                      : 'Carne roja (Celia, Máximo, Renato)'}
                                  </span>
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 hidden sm:inline">
                                  {formatUsd(meal.priceUsd * meal.qty)}
                                </span>
                                <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50">
                                  <button
                                    type="button"
                                    aria-label={`Restar ${meal.nameEs}`}
                                    onClick={() =>
                                      updateMealQty(
                                        activeBlock.id,
                                        activeDay.id,
                                        moment,
                                        meal.id,
                                        -1
                                      )
                                    }
                                    className="min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-600 hover:text-slate-900"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 px-1.5">
                                    {meal.qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Sumar ${meal.nameEs}`}
                                    onClick={() =>
                                      updateMealQty(
                                        activeBlock.id,
                                        activeDay.id,
                                        moment,
                                        meal.id,
                                        1
                                      )
                                    }
                                    className="min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-600 hover:text-slate-900"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`Quitar ${meal.nameEs}`}
                                  onClick={() =>
                                    removeMealFromDay(
                                      activeBlock.id,
                                      activeDay.id,
                                      moment,
                                      meal.id
                                    )
                                  }
                                  className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {isSinglePortionDinner && (
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                                <span className="font-medium">
                                  Este plato rinde solo 1 porción. Si es para la cena grupal, sumá más unidades:
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateMealQty(
                                        activeBlock.id,
                                        activeDay.id,
                                        moment,
                                        meal.id,
                                        1
                                      )
                                    }
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-950 font-bold hover:bg-amber-100"
                                  >
                                    +1 (×2)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateMealQty(
                                        activeBlock.id,
                                        activeDay.id,
                                        moment,
                                        meal.id,
                                        meal.lorenaSafe ? 3 : 2
                                      )
                                    }
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-900 text-white font-bold hover:bg-amber-950"
                                  >
                                    Poner ×{meal.lorenaSafe ? 4 : 3}
                                  </button>
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {/* Smart Lorena Alternative Alert */}
                  {moment === 'dinner' && dinnerNeedsLorenaOption && (
                    <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
                      <p className="text-xs font-semibold text-sky-950">
                        Menú con carne roja detectado — Sumá una opción rápida para Lorena sin cocinar aparte:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {lorenaQuickPicks.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              handleQuickAddCatalog(activeDay.id, 'dinner', item)
                            }
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-sky-300 text-xs font-semibold text-sky-900 hover:bg-sky-100 transition-colors inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {item.nameEs.split('(')[0].trim()} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatUsd(item.priceUsd)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Smart Companion Suggestions */}
                  {moment === 'dinner' &&
                    !dinnerNeedsLorenaOption &&
                    dinnerCompanionSuggestions.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <p className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#0057B8]" />
                          Acompañamientos sugeridos para completar esta cena:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {dinnerCompanionSuggestions.map((comp) => (
                            <button
                              key={comp.id}
                              type="button"
                              onClick={() =>
                                handleQuickAddCatalog(activeDay.id, 'dinner', comp)
                              }
                              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors inline-flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5 text-[#0057B8]" />
                              {comp.nameEs.split('(')[0].trim()} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatUsd(comp.priceUsd)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                </section>
              );
            })}
        </div>

        {/* Right Column on Desktop: Consolidated Block Preview + Park Backpack Guide */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Consolidated Block Purchases */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Resumen consolidado del bloque
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeBlockRange.shortHeadline} · 4 personas.
              </p>
            </div>

            {blockStats.consolidatedItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                Sumá comidas en los días del bloque para ver el cálculo automático de compras.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                {blockStats.consolidatedItems.map((item, idx) => (
                  <li
                    key={`${item.catalogItemId || item.nameEs}-${idx}`}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 truncate">
                        {item.qty}× {item.nameEs}
                      </p>
                      <p className="text-slate-500 truncate">{item.sector}</p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {formatUsd(item.priceUsd * item.qty)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="pt-3 border-t border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between text-sm gap-2">
                <span className="text-slate-600">
                  Estimado este bloque ({activeBlockRange.dayCount}{' '}
                  {activeBlockRange.dayCount === 1 ? 'día' : 'días'})
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                  {formatUsd(blockStats.estimatedTotalUsd)} USD
                </span>
              </div>
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-500">División 25% cada uno (bloque)</span>
                <span className="font-mono tabular-nums font-semibold text-[#0057B8] shrink-0">
                  {formatUsd(blockStats.perPersonUsd)} USD c/u
                </span>
              </div>
              {allBlocksSummary.totalBlocks > 1 && (
                <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between text-xs gap-2">
                  <span className="text-slate-500">
                    Total viaje ({allBlocksSummary.totalBlocks} bloques · {allBlocksSummary.totalDays} días)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                    {formatUsd(allBlocksSummary.tripTotalUsd)} USD
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handlePushBlock}
              disabled={blockStats.consolidatedItems.length === 0}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              Pasar todo este bloque al Súper
            </button>
          </div>

          {/* Park Backpack Visual Quick Guide */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="aspect-[4/3] bg-slate-100 relative">
              {!parkImgError ? (
                <img
                  src={PARK_IMG}
                  alt="Mochila liviana para parques con manzanas, mandarinas, uvas, barritas de granola, trail mix y botellas reutilizables"
                  referrerPolicy="no-referrer"
                  onError={() => setParkImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-sky-50">
                  <Backpack className="w-8 h-8 text-[#0057B8]" />
                </div>
              )}
            </div>
            <div className="p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Guía rápida: Mochila de Parques
              </h3>
              <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <div>
                  <p className="font-semibold text-slate-900">Disney (más flexible)</p>
                  <p>
                    Admite fruta entera o cortada (uvas, manzanas, Cuties), snacks y viandas livianas. Pedí agua con hielo gratis en puestos Quick-Service.
                  </p>
                </div>
                <hr className="border-slate-100" />
                <div>
                  <p className="font-semibold text-slate-900">Universal (más estricto)</p>
                  <p>
                    Evitá comidas grandes: llevá snacks sellados individuales (barritas, pretzels, trail mix, fruit snacks) y botella reutilizable para recargar agua.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Meal Picker Bottom Sheet / Modal */}
      {pickerState && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setPickerState(null)}
        >
          <div
            className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Elegir producto · {MOMENT_META[pickerState.moment].label}
                </h3>
                <p className="text-xs text-slate-500">
                  Tocá cualquier opción para sumarla al día
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar selector"
                onClick={() => setPickerState(null)}
                className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Buscar en español o inglés (ej: Chicken, Alfredo, Grapes)..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPickerLorenaOnly((v) => !v)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    pickerLorenaOnly
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pickerLorenaOnly ? 'Mostrando solo apto Lorena' : 'Filtrar: Solo apto Lorena'}
                </button>
                <span className="text-xs text-slate-500">
                  {filteredPickerItems.length} opciones
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4">
              {filteredPickerItems.map((item) => {
                const itemMetric = extractMetricEquivalent(
                  item.nameEn,
                  item.nameEs,
                  item.unitNote
                );
                const itemYield = inferYieldLabel(item);
                const yieldStyle = getYieldBadgeStyle(itemYield);
                return (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 leading-snug">
                        {item.nameEs}
                      </p>
                      <p className="text-xs font-medium text-[#0057B8] mt-0.5">
                        {item.nameEn}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap mt-1">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${yieldStyle.container}`}
                        >
                          {itemYield}
                        </span>
                        {itemMetric && (
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-700">
                            {itemMetric}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.category} · {item.storage} · {item.prep} ·{' '}
                        {item.lorenaSafe ? 'Apto Lorena' : 'Solo carne roja'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleQuickAddCatalog(pickerState.dayId, pickerState.moment, item)
                      }
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0057B8] text-white text-xs font-semibold hover:bg-[#004494] transition-colors shrink-0 inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span className="font-mono tabular-nums">
                        {formatUsd(getEffectivePrice(item))}
                      </span>
                    </button>
                  </div>
                );
              })}
              {filteredPickerItems.length === 0 && (
                <p className="py-8 text-center text-sm text-slate-500">
                  No hay productos con ese filtro. Probá borrando la búsqueda.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Block Modal */}
      {newBlockOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setNewBlockOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Nuevo bloque de compra
              </h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setNewBlockOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBlock} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Nombre del bloque
                </label>
                <input
                  type="text"
                  required
                  value={newBlockName}
                  onChange={(e) => setNewBlockName(e.target.value)}
                  placeholder="Ej: Compra 3: Días 9 a 11"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Nota o parques incluidos (opcional)
                </label>
                <input
                  type="text"
                  value={newBlockSubtitle}
                  onChange={(e) => setNewBlockSubtitle(e.target.value)}
                  placeholder="Ej: Últimos días antes de salir para Miami"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Cantidad de días a cubrir
                </label>
                <div className="flex items-center gap-2">
                  {[2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setNewBlockDays(n)}
                      className={`flex-1 min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                        newBlockDays === n
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {n} días
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] transition-colors"
              >
                Crear bloque
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
