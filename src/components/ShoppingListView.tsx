import React, { useMemo, useState } from 'react';
import {
  Check,
  Minus,
  Plus,
  Receipt,
  Scale,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import {
  formatUsd,
  getEffectivePrice,
  getRollbackSavings,
  round2,
} from '../lib/calculations';
import {
  extractMetricEquivalent,
  getYieldBadgeStyle,
  inferYieldLabel,
} from '../lib/units';
import { PriceRollbackEditor } from './PriceRollbackEditor';
import { AisleConverterModal } from './AisleConverter';
import { AISLE_SECTORS, AisleSector, ShoppingListItem } from '../types';

interface ShoppingListViewProps {
  onRegisterTicketFromCart: (prefill: {
    description: string;
    amountUsd: number;
    blockId: string;
  }) => void;
}

export const ShoppingListView: React.FC<ShoppingListViewProps> = ({
  onRegisterTicketFromCart,
}) => {
  const {
    shoppingList,
    blocks,
    activeMember,
    addQuickShoppingItem,
    toggleShoppingItem,
    updateShoppingItemQty,
    updateShoppingItemPricing,
    deleteShoppingItem,
    clearCheckedShoppingItems,
  } = useAppStore();

  const [blockFilter, setBlockFilter] = useState<string>('all');
  const [quickEs, setQuickEs] = useState('');
  const [quickEn, setQuickEn] = useState('');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickSector, setQuickSector] = useState<AisleSector>('Snacks y Bebidas');
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [converterOpen, setConverterOpen] = useState(false);

  const quickMetricPreview = useMemo(
    () => extractMetricEquivalent(quickEs, quickEn),
    [quickEn, quickEs]
  );

  const visibleItems = useMemo(() => {
    if (blockFilter === 'all') return shoppingList;
    return shoppingList.filter((item) => item.blockId === blockFilter);
  }, [blockFilter, shoppingList]);

  const stats = useMemo(() => {
    let totalUsd = 0;
    let inCartUsd = 0;
    let totalRollbackSavingsUsd = 0;
    const totalCount = visibleItems.length;
    let checkedCount = 0;

    for (const item of visibleItems) {
      const unitEff = getEffectivePrice(item);
      const sub = unitEff * item.qty;
      totalUsd += sub;
      totalRollbackSavingsUsd += getRollbackSavings(item) * item.qty;
      if (item.checked) {
        inCartUsd += sub;
        checkedCount++;
      }
    }
    const progress = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;
    return {
      totalUsd: round2(totalUsd),
      inCartUsd: round2(inCartUsd),
      totalRollbackSavingsUsd: round2(totalRollbackSavingsUsd),
      totalCount,
      checkedCount,
      progress,
    };
  }, [visibleItems]);

  const groupedBySector = useMemo(() => {
    const groups: Array<{ sector: AisleSector; items: ShoppingListItem[] }> = [];
    for (const sector of AISLE_SECTORS) {
      const items = visibleItems
        .filter((i) => i.sector === sector)
        .sort((a, b) => Number(a.checked) - Number(b.checked));
      if (items.length > 0) {
        groups.push({ sector, items });
      }
    }
    return groups;
  }, [visibleItems]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEs.trim()) return;
    addQuickShoppingItem({
      blockId: blockFilter === 'all' ? blocks[0]?.id || 'general' : blockFilter,
      nameEs: quickEs.trim(),
      nameEn: quickEn.trim() || quickEs.trim(),
      sector: quickSector,
      priceUsd: Math.max(0, parseFloat(quickPrice) || 0),
      qty: 1,
      checked: false,
      lorenaSafe: true,
      addedBy: activeMember,
    });
    setQuickEs('');
    setQuickEn('');
    setQuickPrice('');
  };

  const handleCheckoutToExpenses = () => {
    const targetBlock = blocks.find((b) => b.id === blockFilter);
    const amount = stats.inCartUsd > 0 ? stats.inCartUsd : stats.totalUsd;
    onRegisterTicketFromCart({
      description: targetBlock
        ? `Walmart Kissimmee — ${targetBlock.name}`
        : 'Walmart Kissimmee — Compra Súper',
      amountUsd: round2(amount),
      blockId: targetBlock?.id || blocks[0]?.id || 'general',
    });
  };

  return (
    <div className="space-y-5">
      {/* Top Cart Summary Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              Modo Súper · Medidas en g / kg / L · Rendimiento por envase · Tocá el precio para Rollback
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Lista de Compras
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setConverterOpen(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Scale className="w-4 h-4 text-[#0057B8]" />
              Conversor oz / lb / L
            </button>
            {stats.checkedCount > 0 && (
              <button
                type="button"
                onClick={() => clearCheckedShoppingItems(blockFilter)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
              >
                Limpiar tildados ({stats.checkedCount})
              </button>
            )}
            <button
              type="button"
              disabled={stats.totalCount === 0}
              onClick={handleCheckoutToExpenses}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Receipt className="w-4 h-4" />
              Pasar compra a Caja Común
            </button>
          </div>
        </div>

        {/* 3-metric USD progress strip */}
        <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Total estimado</p>
            <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-slate-900 mt-0.5">
              {formatUsd(stats.totalUsd)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Ya en carrito</p>
            <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-emerald-700 mt-0.5">
              {formatUsd(stats.inCartUsd)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Por persona (25%)</p>
            <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-[#0057B8] mt-0.5">
              {formatUsd(stats.totalUsd / 4)}
            </p>
          </div>
        </div>

        {stats.totalRollbackSavingsUsd > 0 && (
          <div className="px-4 py-2.5 rounded-xl bg-[#FFC220]/25 border border-amber-400 flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-[#991B1B] inline-flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-[#DC2626]" />
              Ahorro acumulado por Ofertas Rollback
            </span>
            <span className="font-mono tabular-nums text-sm font-extrabold text-[#991B1B]">
              -{formatUsd(stats.totalRollbackSavingsUsd)} USD
            </span>
          </div>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">
              {stats.checkedCount} de {stats.totalCount} productos en el carrito
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {stats.progress}%
            </span>
          </div>
          <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-200"
              style={{ width: `${stats.progress}%` }}
            />
          </div>
        </div>
      </section>

      {/* Block Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setBlockFilter('all')}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
            blockFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
        >
          Todos ({shoppingList.length})
        </button>
        {blocks.map((block) => {
          const count = shoppingList.filter((i) => i.blockId === block.id).length;
          const active = blockFilter === block.id;
          return (
            <button
              key={block.id}
              type="button"
              onClick={() => setBlockFilter(block.id)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              {block.name} ({count})
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setBlockFilter('general')}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
            blockFilter === 'general'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
        >
          Sueltos ({shoppingList.filter((i) => i.blockId === 'general').length})
        </button>
      </div>

      {/* Quick Add Inline Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={quickEs}
            onChange={(e) => setQuickEs(e.target.value)}
            placeholder="Agregar rápido (ej: Queso rallado 16 oz, Jugo 1 galón)..."
            className="sm:col-span-4 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
          />
          <input
            type="text"
            value={quickEn}
            onChange={(e) => setQuickEn(e.target.value)}
            placeholder="Nombre en inglés (opcional)"
            className="sm:col-span-3 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
          />
          <select
            aria-label="Sector del supermercado"
            value={quickSector}
            onChange={(e) => setQuickSector(e.target.value as AisleSector)}
            className="sm:col-span-2 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
          >
            {AISLE_SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            min="0"
            value={quickPrice}
            onChange={(e) => setQuickPrice(e.target.value)}
            placeholder="$ USD"
            className="sm:col-span-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
          />
          <button
            type="submit"
            disabled={!quickEs.trim()}
            className="sm:col-span-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Sumar
          </button>
        </div>
        {quickMetricPreview && (
          <p className="text-xs font-mono font-semibold text-[#0057B8]">
            Equivalencia detectada: {quickMetricPreview}
          </p>
        )}
      </form>

      {/* Grouped Aisle Lists */}
      {groupedBySector.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <p className="text-base font-semibold text-slate-900">
            Tu lista está vacía para este filtro
          </p>
          <p className="text-sm text-slate-500">
            Sumá productos desde el Planificador, el Catálogo Walmart o el Buzón de Antojos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {groupedBySector.map(({ sector, items }) => {
            const pendingCount = items.filter((i) => !i.checked).length;
            return (
              <section
                key={sector}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    {sector}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {pendingCount === 0
                      ? 'Sector completo'
                      : `${pendingCount} por agarrar`}
                  </span>
                </div>

                <ul className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const effectiveUnit = getEffectivePrice(item);
                    const totalSavings = round2(getRollbackSavings(item) * item.qty);
                    const isEditingPrice = editingPriceId === item.id;
                    const metricText = extractMetricEquivalent(
                      item.nameEn,
                      item.nameEs,
                      item.unitNote
                    );
                    const yieldLabel = inferYieldLabel(item);
                    const yieldStyle = getYieldBadgeStyle(yieldLabel);
                    const isSinglePortion = yieldLabel === '1 porción (Individual)';

                    return (
                      <li
                        key={item.id}
                        className={`px-4 py-3.5 space-y-3 transition-colors ${
                          item.checked ? 'bg-slate-50/70' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {/* Big thumb-friendly checkbox (44x44 hitbox) */}
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={item.checked}
                            aria-label={`Marcar ${item.nameEs} como ${
                              item.checked ? 'pendiente' : 'en el carrito'
                            }`}
                            onClick={() => toggleShoppingItem(item.id)}
                            className="min-h-[44px] min-w-[44px] -ml-1.5 -mt-1 flex items-center justify-center shrink-0"
                          >
                            <span
                              className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center transition-colors ${
                                item.checked
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {item.checked && <Check className="w-4 h-4 stroke-[3]" />}
                            </span>
                          </button>

                          {/* Main clickable item body */}
                          <button
                            type="button"
                            onClick={() => toggleShoppingItem(item.id)}
                            className="flex-1 min-w-0 text-left py-0.5 space-y-1"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p
                                className={`text-sm font-semibold leading-snug ${
                                  item.checked
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900'
                                }`}
                              >
                                {item.nameEs}
                              </p>
                              {item.isRollback && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#FFC220] text-[#991B1B] text-[10px] font-extrabold uppercase tracking-wide">
                                  Rollback
                                </span>
                              )}
                            </div>

                            <p
                              className={`text-xs font-medium ${
                                item.checked ? 'text-slate-400' : 'text-[#0057B8]'
                              }`}
                            >
                              {item.nameEn}
                            </p>

                            {/* Metric equivalent & Yield label */}
                            <div className="flex items-center gap-2 flex-wrap pt-0.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                                  item.checked
                                    ? 'bg-slate-100 text-slate-400 border-slate-200'
                                    : yieldStyle.container
                                }`}
                              >
                                <Users className="w-3 h-3 shrink-0" />
                                {yieldLabel}
                              </span>
                              {metricText && (
                                <span
                                  className={`font-mono tabular-nums text-[11px] font-semibold ${
                                    item.checked ? 'text-slate-400' : 'text-slate-700'
                                  }`}
                                >
                                  {metricText}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-slate-500">
                              {item.storage ? `${item.storage} · ` : ''}
                              {item.lorenaSafe ? 'Apto Lorena' : 'Carne roja'} · Sumó{' '}
                              {item.addedBy}
                              {item.note ? ` · ${item.note}` : ''}
                            </p>

                            {totalSavings > 0 && (
                              <p className="font-mono tabular-nums text-[11px] font-semibold text-emerald-700">
                                Ahorrás {formatUsd(totalSavings)} USD en oferta
                              </p>
                            )}
                          </button>

                          {/* Right quantity & price controls */}
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPriceId(isEditingPrice ? null : item.id)
                              }
                              title="Tocar para editar precio o marcar Rollback"
                              className="text-right rounded-lg px-1.5 py-0.5 -mr-1.5 hover:bg-amber-50 transition-colors"
                            >
                              {item.isRollback ? (
                                <div className="flex items-baseline justify-end gap-1.5">
                                  <span className="font-mono tabular-nums text-[11px] text-slate-400 line-through">
                                    {formatUsd(item.priceUsd * item.qty)}
                                  </span>
                                  <span
                                    className={`font-mono tabular-nums text-sm font-bold ${
                                      item.checked ? 'text-slate-400' : 'text-[#B91C1C]'
                                    }`}
                                  >
                                    {formatUsd(effectiveUnit * item.qty)}
                                  </span>
                                </div>
                              ) : (
                                <span
                                  className={`font-mono tabular-nums text-sm font-bold ${
                                    item.checked ? 'text-slate-400' : 'text-slate-900'
                                  }`}
                                >
                                  {formatUsd(effectiveUnit * item.qty)}
                                </span>
                              )}
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Editar precio u oferta de ${item.nameEs}`}
                                onClick={() =>
                                  setEditingPriceId(isEditingPrice ? null : item.id)
                                }
                                className={`min-h-[38px] min-w-[34px] rounded-xl flex items-center justify-center border transition-colors ${
                                  item.isRollback
                                    ? 'bg-[#FFC220] text-[#991B1B] border-[#DC2626]'
                                    : 'bg-white text-slate-500 border-slate-200 hover:bg-amber-50 hover:text-slate-900'
                                }`}
                              >
                                <Tag className="w-3.5 h-3.5" />
                              </button>
                              <div className="flex items-center border border-slate-200 rounded-xl bg-white">
                                <button
                                  type="button"
                                  aria-label={`Restar cantidad de ${item.nameEs}`}
                                  onClick={() => updateShoppingItemQty(item.id, -1)}
                                  className="min-h-[38px] min-w-[32px] flex items-center justify-center text-slate-600 hover:text-slate-900"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-mono tabular-nums text-xs font-bold text-slate-900 px-1.5">
                                  {item.qty}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Sumar cantidad de ${item.nameEs}`}
                                  onClick={() => updateShoppingItemQty(item.id, 1)}
                                  className="min-h-[38px] min-w-[32px] flex items-center justify-center text-slate-600 hover:text-slate-900"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <button
                                type="button"
                                aria-label={`Borrar ${item.nameEs}`}
                                onClick={() => deleteShoppingItem(item.id)}
                                className="min-h-[38px] min-w-[34px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Quick multi-unit prompt if 1-portion individual item with qty 1 */}
                        {isSinglePortion && item.qty === 1 && !item.checked && (
                          <div className="ml-10 flex items-center justify-between gap-2 text-[11px] text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-1.5">
                            <span>Es individual (1 porción). ¿Llevás más para el grupo?</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateShoppingItemQty(item.id, item.lorenaSafe ? 3 : 2)
                              }
                              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-amber-900 text-white font-bold hover:bg-amber-950 whitespace-nowrap shrink-0"
                            >
                              Subir a ×{item.lorenaSafe ? 4 : 3}
                            </button>
                          </div>
                        )}

                        {isEditingPrice && (
                          <PriceRollbackEditor
                            basePriceUsd={item.priceUsd}
                            isRollback={item.isRollback}
                            rollbackPriceUsd={item.rollbackPriceUsd}
                            qty={item.qty}
                            onSave={(patch) => {
                              updateShoppingItemPricing(item.id, patch);
                              setEditingPriceId(null);
                            }}
                            onCancel={() => setEditingPriceId(null)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* Aisle Metric Converter Modal */}
      <AisleConverterModal
        open={converterOpen}
        onClose={() => setConverterOpen(false)}
      />
    </div>
  );
};
