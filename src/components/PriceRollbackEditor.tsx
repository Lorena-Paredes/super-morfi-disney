import React, { useState } from 'react';
import { Check, Tag, X } from 'lucide-react';
import { formatUsd, round2 } from '../lib/calculations';

interface PriceRollbackEditorProps {
  basePriceUsd: number;
  isRollback?: boolean;
  rollbackPriceUsd?: number;
  qty?: number;
  onSave: (patch: {
    priceUsd: number;
    isRollback: boolean;
    rollbackPriceUsd?: number;
  }) => void;
  onCancel: () => void;
}

export const PriceRollbackEditor: React.FC<PriceRollbackEditorProps> = ({
  basePriceUsd,
  isRollback = false,
  rollbackPriceUsd,
  qty = 1,
  onSave,
  onCancel,
}) => {
  const [baseStr, setBaseStr] = useState(basePriceUsd.toFixed(2));
  const [rollbackOn, setRollbackOn] = useState(isRollback);
  const [promoStr, setPromoStr] = useState(
    typeof rollbackPriceUsd === 'number'
      ? rollbackPriceUsd.toFixed(2)
      : Math.max(0, round2(basePriceUsd * 0.85)).toFixed(2)
  );

  const baseNum = Math.max(0, parseFloat(baseStr) || 0);
  const promoNum = Math.max(0, parseFloat(promoStr) || 0);
  const unitSavings = rollbackOn && promoNum < baseNum ? round2(baseNum - promoNum) : 0;
  const totalSavings = round2(unitSavings * qty);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      priceUsd: baseNum,
      isRollback: rollbackOn,
      rollbackPriceUsd: rollbackOn ? promoNum : undefined,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-300/80 space-y-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">
          Editar precio y oferta Walmart
        </span>
        <button
          type="button"
          onClick={() => setRollbackOn((v) => !v)}
          aria-pressed={rollbackOn}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 border ${
            rollbackOn
              ? 'bg-[#FFC220] text-[#991B1B] border-[#DC2626]'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          {rollbackOn ? 'Oferta / Rollback ACTIVA' : 'Marcar Oferta / Rollback'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-600">
            Precio base (USD)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={baseStr}
            onChange={(e) => setBaseStr(e.target.value)}
            className="w-full min-h-[42px] px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-[#991B1B]">
            Precio Rollback (USD)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            disabled={!rollbackOn}
            value={promoStr}
            onChange={(e) => setPromoStr(e.target.value)}
            className="w-full min-h-[42px] px-3 py-1.5 rounded-lg bg-white border border-red-300 text-sm font-mono tabular-nums disabled:opacity-45 disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>
      </div>

      {rollbackOn && (
        <p className="text-xs font-semibold text-[#991B1B]">
          {unitSavings > 0
            ? `Ahorro: ${formatUsd(unitSavings)} USD por unidad${
                qty > 1 ? ` (${formatUsd(totalSavings)} total)` : ''
              }`
            : 'Ingresá un precio Rollback menor al precio base para ver el ahorro.'}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" />
          Cancelar
        </button>
        <button
          type="submit"
          className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#0057B8] text-white text-xs font-semibold hover:bg-[#004494] inline-flex items-center gap-1"
        >
          <Check className="w-3.5 h-3.5" />
          Guardar
        </button>
      </div>
    </form>
  );
};
