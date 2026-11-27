import React, { useState } from 'react';
import { Scale, X } from 'lucide-react';
import { convertUsUnit, UsUnit } from '../lib/units';

interface AisleConverterProps {
  open: boolean;
  onClose: () => void;
}

const UNITS: Array<{ id: UsUnit; label: string; sub: string }> = [
  { id: 'oz', label: 'oz', sub: 'Peso' },
  { id: 'lb', label: 'lb', sub: 'Libras' },
  { id: 'fl oz', label: 'fl oz', sub: 'Líquido' },
  { id: 'gal', label: 'galón', sub: 'Litros' },
];

const QUICK_PRESETS: Array<{ value: string; unit: UsUnit; label: string }> = [
  { value: '8', unit: 'oz', label: '8 oz' },
  { value: '12', unit: 'oz', label: '12 oz' },
  { value: '16', unit: 'oz', label: '16 oz' },
  { value: '20', unit: 'oz', label: '20 oz' },
  { value: '32', unit: 'oz', label: '32 oz' },
  { value: '3', unit: 'lb', label: '3 lb' },
  { value: '16.9', unit: 'fl oz', label: '16.9 fl oz' },
  { value: '1', unit: 'gal', label: '1 galón' },
];

export const AisleConverterModal: React.FC<AisleConverterProps> = ({
  open,
  onClose,
}) => {
  const [inputVal, setInputVal] = useState('32');
  const [unit, setUnit] = useState<UsUnit>('oz');

  if (!open) return null;

  const numeric = parseFloat(inputVal.replace(',', '.')) || 0;
  const result = convertUsUnit(numeric, unit);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0057B8] flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Conversor Rápido de Góndola
              </h2>
              <p className="text-xs text-slate-500">
                Medidas de Walmart EE.UU. a gramos, kilos y litros
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar conversor"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Amount input */}
          <div className="space-y-1.5">
            <label
              htmlFor="aisle-converter-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Ingresá la medida del envase
            </label>
            <input
              id="aisle-converter-input"
              type="text"
              inputMode="decimal"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Ej: 16, 32, 3"
              className="w-full min-h-[52px] px-4 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-2xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
            />
          </div>

          {/* Unit buttons */}
          <div className="grid grid-cols-4 gap-2">
            {UNITS.map((u) => {
              const active = unit === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUnit(u.id)}
                  className={`min-h-[52px] px-2 py-2 rounded-xl border text-center transition-colors ${
                    active
                      ? 'bg-[#0057B8] text-white border-[#0057B8]'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="block text-sm font-bold">{u.label}</span>
                  <span
                    className={`block text-[10px] ${
                      active ? 'text-sky-100' : 'text-slate-500'
                    }`}
                  >
                    {u.sub}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Instant Metric Result */}
          <div className="p-5 rounded-2xl bg-slate-900 text-white text-center space-y-1">
            <p className="text-xs text-slate-300">
              {numeric > 0 ? `${inputVal} ${unit} equivale aproximadamente a:` : 'Ingresá un número arriba'}
            </p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#FFC220]">
              {numeric > 0 ? result.practicalMetric : '—'}
            </p>
            {numeric > 0 && (
              <p className="font-mono tabular-nums text-xs text-slate-300">
                Exacto: {result.exactMetric}
                {result.secondaryMetric ? ` · ${result.secondaryMetric}` : ''}
              </p>
            )}
          </div>

          {/* One-tap Walmart common package presets */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600">
              Medidas típicas de Walmart (1 toque):
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setInputVal(p.value);
                    setUnit(p.unit);
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
