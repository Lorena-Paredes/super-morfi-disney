import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  Scale,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  Users,
  X,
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
import {
  AISLE_SECTORS,
  AisleSector,
  CATALOG_CATEGORIES,
  CatalogCategory,
  CatalogItem,
  PrepMethod,
  StorageType,
  YIELD_LABELS,
  YieldLabel,
} from '../types';

interface CatalogViewProps {
  onGoToShopping: () => void;
}

const DEFAULT_FORM: Omit<CatalogItem, 'id'> = {
  nameEs: '',
  nameEn: '',
  brand: 'Marketside',
  category: 'Cenas Compartidas',
  sector: 'Platos Listos / Deli',
  priceUsd: 5.99,
  isRollback: false,
  rollbackPriceUsd: undefined,
  unitNote: '32 oz · Tamaño familiar',
  storage: 'Heladera',
  prep: 'Microondas',
  lorenaSafe: true,
  servings: 4,
  yieldLabel: 'Rinde 4 porciones (Familiar)',
  notes: '',
};

const WALMART_WEEKLY_ADS_URL = 'https://www.walmart.com/c/kp/weekly-ads-grocery';

export const CatalogView: React.FC<CatalogViewProps> = ({ onGoToShopping }) => {
  const {
    catalog,
    shoppingList,
    blocks,
    activeBlockId,
    setActiveBlockId,
    addCatalogItem,
    updateCatalogItem,
    updateCatalogPricing,
    deleteCatalogItem,
    addCatalogToShoppingList,
    updateShoppingItemQty,
  } = useAppStore();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | CatalogCategory>('Todos');
  const [lorenaOnly, setLorenaOnly] = useState(false);
  const [rollbackOnly, setRollbackOnly] = useState(false);
  const [converterOpen, setConverterOpen] = useState(false);

  // Inline price/rollback editor ID
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);

  // Add/Edit Product Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<CatalogItem, 'id'>>(DEFAULT_FORM);

  // Live metric preview while creating/editing product
  const liveFormMetric = useMemo(
    () => extractMetricEquivalent(form.nameEs, form.nameEn, form.unitNote),
    [form.nameEn, form.nameEs, form.unitNote]
  );

  // Map catalogItemId -> shoppingList item for active block
  const inListByCatalogId = useMemo(() => {
    const map = new Map<string, { id: string; qty: number }>();
    for (const item of shoppingList) {
      if (item.blockId === activeBlockId && item.catalogItemId) {
        map.set(item.catalogItemId, { id: item.id, qty: item.qty });
      }
    }
    return map;
  }, [activeBlockId, shoppingList]);

  const activeBlockTotalUsd = useMemo(() => {
    return shoppingList
      .filter((item) => item.blockId === activeBlockId)
      .reduce((acc, item) => acc + getEffectivePrice(item) * item.qty, 0);
  }, [activeBlockId, shoppingList]);

  const activeBlockUnits = useMemo(() => {
    return shoppingList
      .filter((item) => item.blockId === activeBlockId)
      .reduce((acc, item) => acc + item.qty, 0);
  }, [activeBlockId, shoppingList]);

  const rollbackCount = useMemo(
    () => catalog.filter((c) => c.isRollback).length,
    [catalog]
  );

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (selectedCategory !== 'Todos' && item.category !== selectedCategory) return false;
      if (lorenaOnly && !item.lorenaSafe) return false;
      if (rollbackOnly && !item.isRollback) return false;
      if (!q) return true;
      return (
        item.nameEs.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q) ||
        inferYieldLabel(item).toLowerCase().includes(q)
      );
    });
  }, [catalog, lorenaOnly, rollbackOnly, search, selectedCategory]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(DEFAULT_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: CatalogItem) => {
    setEditingId(item.id);
    const { id: _id, ...rest } = item;
    setForm({
      ...rest,
      yieldLabel: inferYieldLabel(item),
    });
    setModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameEs.trim()) return;
    const basePrice = Math.max(0, Number(form.priceUsd) || 0);
    const selectedYield = form.yieldLabel || inferYieldLabel(form);
    const inferredServings =
      selectedYield === '1 porción (Individual)'
        ? 1
        : selectedYield === '2 a 3 porciones'
          ? 3
          : 4;
    const cleaned: Omit<CatalogItem, 'id'> = {
      ...form,
      nameEs: form.nameEs.trim(),
      nameEn: form.nameEn.trim() || form.nameEs.trim(),
      priceUsd: round2(basePrice),
      isRollback: Boolean(form.isRollback),
      rollbackPriceUsd:
        form.isRollback && typeof form.rollbackPriceUsd === 'number'
          ? round2(Math.max(0, form.rollbackPriceUsd))
          : undefined,
      yieldLabel: selectedYield,
      servings: inferredServings,
    };
    if (editingId) {
      updateCatalogItem({ ...cleaned, id: editingId });
    } else {
      addCatalogItem(cleaned);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header & Live Accumulated Budget Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500">
              Modo Góndola Bilingüe · Equivalencias automáticas a g / kg / L · Porciones por envase
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Catálogo Walmart Orlando
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              Cada producto muestra su nombre en inglés, la medida convertida a gramos/kilos/litros y cuántas porciones rinde. Tocá cualquier precio para editarlo o marcar Rollback.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between sm:justify-start gap-4">
              <div>
                <p className="text-xs text-slate-500">Acumulado en lista ({activeBlockUnits})</p>
                <p className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {formatUsd(activeBlockTotalUsd)}{' '}
                  <span className="text-xs font-medium text-[#0057B8]">
                    ({formatUsd(activeBlockTotalUsd / 4)} c/u)
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToShopping}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Ver lista
              </button>
            </div>

            <button
              type="button"
              onClick={() => setConverterOpen(true)}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Scale className="w-4 h-4 text-[#0057B8]" />
              Conversor oz / lb / L
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nuevo producto
            </button>
          </div>
        </div>

        {/* Walmart Weekly Ads & Rollbacks Direct Link Bar */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900">
              Ofertas semanales de comida en Walmart (Weekly Ads &amp; Rollbacks)
            </p>
            <p className="text-xs text-slate-600">
              Las ofertas semanales (Weekly Ads) y Rollbacks se renuevan todos los domingos.
            </p>
          </div>
          <a
            href={WALMART_WEEKLY_ADS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FFC220] text-slate-950 border border-amber-400 text-xs font-bold hover:bg-[#f5b400] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Tag className="w-4 h-4 text-[#B91C1C]" />
            Ver Weekly Ads Walmart
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* Search, Destination Block & Filters */}
      <section className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar en español o inglés (ej: Rotisserie, Water, Alfredo)..."
              className="w-full min-h-[46px] pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Bloque destino para agregar productos"
              value={activeBlockId}
              onChange={(e) => setActiveBlockId(e.target.value)}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
            >
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  Sumar a: {b.name}
                </option>
              ))}
              <option value="general">Sumar a: Sueltos / General</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setLorenaOnly((v) => !v)}
              className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                lorenaOnly
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {lorenaOnly ? 'Apto Lorena (ON)' : 'Solo apto Lorena'}
            </button>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setRollbackOnly((v) => !v)}
              className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                rollbackOnly
                  ? 'bg-[#FFC220] text-[#991B1B] border-[#DC2626]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Tag className="w-3.5 h-3.5 text-[#DC2626]" />
              Rollbacks ({rollbackCount})
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(['Todos', ...CATALOG_CATEGORIES] as const).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredCatalog.map((item) => {
          const inList = inListByCatalogId.get(item.id);
          const effectivePrice = getEffectivePrice(item);
          const savings = getRollbackSavings(item);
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
            <article
              key={item.id}
              className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                item.isRollback ? 'border-amber-400' : 'border-slate-200'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      {item.brand} · {item.category}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 leading-snug mt-0.5">
                      {item.nameEs}
                    </h2>
                  </div>

                  {/* Clickable Price + Rollback display */}
                  <button
                    type="button"
                    onClick={() =>
                      setEditingPriceId(isEditingPrice ? null : item.id)
                    }
                    title="Tocar para editar precio o marcar Oferta Rollback"
                    className="text-right shrink-0 group rounded-xl px-2 py-1 -mr-2 -mt-1 hover:bg-amber-50 transition-colors"
                  >
                    {item.isRollback ? (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FFC220] text-[#991B1B] text-[10px] font-extrabold tracking-wide uppercase">
                          Rollback
                        </span>
                        <div className="flex items-baseline justify-end gap-1.5">
                          <span className="font-mono tabular-nums text-xs text-slate-400 line-through">
                            {formatUsd(item.priceUsd)}
                          </span>
                          <span className="font-mono tabular-nums text-lg font-bold text-[#B91C1C]">
                            {formatUsd(effectivePrice)}
                          </span>
                        </div>
                        {savings > 0 && (
                          <p className="font-mono tabular-nums text-[11px] font-semibold text-emerald-700">
                            Ahorrás {formatUsd(savings)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div>
                        <p className="font-mono tabular-nums text-lg font-bold text-slate-900 group-hover:text-[#0057B8]">
                          {formatUsd(effectivePrice)}
                        </p>
                        <p className="text-[10px] font-medium text-slate-400 group-hover:text-[#0057B8]">
                          Editar / Rollback
                        </p>
                      </div>
                    )}
                  </button>
                </div>

                {/* Visible Yield / Portions & Auto Metric Row */}
                <div className="space-y-1.5">
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${yieldStyle.container}`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>{yieldLabel}</span>
                  </div>

                  {metricText && (
                    <p className="font-mono tabular-nums text-xs font-semibold text-slate-700">
                      Medida: {metricText}
                    </p>
                  )}
                </div>

                {/* Inline Price & Rollback Editor */}
                {isEditingPrice && (
                  <PriceRollbackEditor
                    basePriceUsd={item.priceUsd}
                    isRollback={item.isRollback}
                    rollbackPriceUsd={item.rollbackPriceUsd}
                    onSave={(patch) => {
                      updateCatalogPricing(item.id, patch);
                      setEditingPriceId(null);
                    }}
                    onCancel={() => setEditingPriceId(null)}
                  />
                )}

                {/* Exact English Walmart Shelf Name */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <p className="text-[11px] text-slate-500">En góndola Walmart:</p>
                  <p className="text-xs font-semibold text-[#0057B8] leading-snug mt-0.5">
                    {item.nameEn}
                  </p>
                </div>

                {/* Clean unboxed metadata */}
                <p className="text-xs text-slate-600 leading-relaxed">
                  {item.unitNote} · {item.storage} · {item.prep}
                </p>

                <p
                  className={`text-xs font-medium ${
                    item.lorenaSafe ? 'text-emerald-700' : 'text-amber-800'
                  }`}
                >
                  {item.lorenaSafe
                    ? 'Apto Lorena y todo el grupo'
                    : 'Solo carne roja · Celia, Máximo y Renato'}
                </p>

                {item.notes && (
                  <p className="text-xs text-slate-500 leading-relaxed">{item.notes}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                {/* Quick multi-unit helper if 1-portion meal */}
                {isSinglePortion && !inList && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2">
                    <span className="font-medium">
                      Envase individual · ¿Para cena grupal?
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        addCatalogToShoppingList(
                          item,
                          activeBlockId,
                          item.lorenaSafe ? 4 : 3
                        )
                      }
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-900 text-white font-bold hover:bg-amber-950 whitespace-nowrap shrink-0"
                    >
                      Sumar ×{item.lorenaSafe ? 4 : 3}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPriceId(isEditingPrice ? null : item.id)
                      }
                      className={`min-h-[42px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1 ${
                        item.isRollback
                          ? 'bg-[#FFC220] text-[#991B1B] border-[#DC2626]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-slate-900'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                      {item.isRollback ? 'Rollback' : 'Oferta'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Editar detalles de ${item.nameEs}`}
                      onClick={() => openEditModal(item)}
                      className="min-h-[42px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar ${item.nameEs}`}
                      onClick={() => deleteCatalogItem(item.id)}
                      className="min-h-[42px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {inList ? (
                    <div className="flex items-center gap-1 bg-sky-50 border border-sky-200 rounded-xl px-1">
                      <button
                        type="button"
                        aria-label={`Restar ${item.nameEs} de la lista`}
                        onClick={() => updateShoppingItemQty(inList.id, -1)}
                        className="min-h-[42px] min-w-[36px] flex items-center justify-center text-[#0057B8] hover:text-[#004494]"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#0057B8] px-1 whitespace-nowrap">
                        {inList.qty} en lista
                      </span>
                      <button
                        type="button"
                        aria-label={`Sumar ${item.nameEs} a la lista`}
                        onClick={() => updateShoppingItemQty(inList.id, 1)}
                        className="min-h-[42px] min-w-[36px] flex items-center justify-center text-[#0057B8] hover:text-[#004494]"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addCatalogToShoppingList(item, activeBlockId)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0057B8] text-white text-xs font-semibold hover:bg-[#004494] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      A la lista
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {filteredCatalog.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <p className="text-base font-semibold text-slate-900">
            No encontramos productos con ese filtro
          </p>
          <p className="text-sm text-slate-500">
            Podés limpiar la búsqueda o crear un nuevo producto personalizado de Walmart.
          </p>
        </div>
      )}

      {/* Aisle Metric Converter Modal */}
      <AisleConverterModal
        open={converterOpen}
        onClose={() => setConverterOpen(false)}
      />

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'Editar producto' : 'Nuevo producto Walmart'}
              </h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Nombre en español
                </label>
                <input
                  type="text"
                  required
                  value={form.nameEs}
                  onChange={(e) => setForm({ ...form, nameEs: e.target.value })}
                  placeholder="Ej: Yogur Griego con Frutos Rojos (32 oz)"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Nombre exacto en inglés (góndola Walmart)
                </label>
                <input
                  type="text"
                  required
                  value={form.nameEn}
                  onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                  placeholder="Ej: Great Value Greek Yogurt Mixed Berry (32 oz)"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>

              {/* Size / US Measure input with LIVE metric conversion */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Tamaño / Medida EE.UU. (escribí oz, lb, fl oz o galón)
                </label>
                <input
                  type="text"
                  value={form.unitNote}
                  onChange={(e) => setForm({ ...form, unitNote: e.target.value })}
                  placeholder="Ej: 32 oz · 3 lb · 16.9 fl oz · 1 galón"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
                {liveFormMetric && (
                  <p className="text-xs font-semibold text-[#0057B8] bg-sky-50 border border-sky-200 rounded-lg px-3 py-1.5 font-mono tabular-nums">
                    Equivalencia automática: {liveFormMetric}
                  </p>
                )}
              </div>

              {/* Portions / Yield Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Porciones y rendimiento del envase
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {YIELD_LABELS.map((label) => {
                    const selected = (form.yieldLabel || inferYieldLabel(form)) === label;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, yieldLabel: label as YieldLabel })
                        }
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Precio base (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.priceUsd}
                    onChange={(e) =>
                      setForm({ ...form, priceUsd: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Línea / Marca
                  </label>
                  <select
                    value={form.brand}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        brand: e.target.value as CatalogItem['brand'],
                      })
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="Marketside">Marketside</option>
                    <option value="Freshness Guaranteed">Freshness Guaranteed</option>
                    <option value="Great Value">Great Value</option>
                    <option value="Walmart / Varios">Walmart / Varios</option>
                  </select>
                </div>
              </div>

              {/* Rollback Toggle inside Modal */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-300 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-bold text-[#991B1B] inline-flex items-center gap-1.5">
                    <Tag className="w-4 h-4" />
                    Activar Oferta / Rollback Walmart
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(form.isRollback)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        isRollback: e.target.checked,
                        rollbackPriceUsd:
                          e.target.checked && form.rollbackPriceUsd === undefined
                            ? round2(form.priceUsd * 0.85)
                            : form.rollbackPriceUsd,
                      })
                    }
                    className="w-5 h-5 rounded accent-red-600"
                  />
                </label>

                {form.isRollback && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#991B1B]">
                      Precio promocional Rollback (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.rollbackPriceUsd ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          rollbackPriceUsd: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-red-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    {typeof form.rollbackPriceUsd === 'number' &&
                      form.rollbackPriceUsd < form.priceUsd && (
                        <p className="text-xs font-semibold text-emerald-700">
                          Ahorro estimado: {formatUsd(form.priceUsd - form.rollbackPriceUsd)} USD
                        </p>
                      )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Categoría
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as CatalogCategory })
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {CATALOG_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Sector en el súper
                  </label>
                  <select
                    value={form.sector}
                    onChange={(e) =>
                      setForm({ ...form, sector: e.target.value as AisleSector })
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {AISLE_SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Conservación
                  </label>
                  <select
                    value={form.storage}
                    onChange={(e) =>
                      setForm({ ...form, storage: e.target.value as StorageType })
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="Heladera">Heladera</option>
                    <option value="Freezer">Freezer</option>
                    <option value="Despensa">Despensa</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Preparación
                  </label>
                  <select
                    value={form.prep}
                    onChange={(e) =>
                      setForm({ ...form, prep: e.target.value as PrepMethod })
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="Microondas">Microondas</option>
                    <option value="Horno tostador">Horno tostador</option>
                    <option value="Hornallas">Hornallas</option>
                    <option value="Cafetera">Cafetera</option>
                    <option value="Listo para comer">Listo para comer</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer min-h-[48px]">
                <input
                  type="checkbox"
                  checked={form.lorenaSafe}
                  onChange={(e) => setForm({ ...form, lorenaSafe: e.target.checked })}
                  className="w-5 h-5 rounded accent-emerald-700"
                />
                <span className="text-xs font-medium text-slate-800">
                  Apto Lorena (sin carne roja ni pescado)
                </span>
              </label>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] transition-colors"
              >
                {editingId ? 'Guardar cambios' : 'Agregar al catálogo'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
