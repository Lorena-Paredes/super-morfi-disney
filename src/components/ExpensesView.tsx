import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import {
  buildWhatsappSettlementText,
  calculateExpenseSummary,
  formatUsd,
} from '../lib/calculations';
import { MEMBER_STYLES } from '../data/initialData';
import { GROUP_MEMBERS, GroupMember } from '../types';

export interface ExpensePrefill {
  description: string;
  amountUsd: number;
  blockId: string;
}

interface ExpensesViewProps {
  prefill: ExpensePrefill | null;
  onClearPrefill: () => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  prefill,
  onClearPrefill,
}) => {
  const {
    expenses,
    blocks,
    activeMember,
    addExpense,
    deleteExpense,
    showToast,
  } = useAppStore();

  const todayIso = new Date().toISOString().slice(0, 10);

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState<GroupMember>(activeMember);
  const [blockId, setBlockId] = useState<string>(blocks[0]?.id || 'general');
  const [dateIso, setDateIso] = useState(todayIso);
  const [note, setNote] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    if (prefill) {
      setDescription(prefill.description);
      setAmount(prefill.amountUsd > 0 ? prefill.amountUsd.toFixed(2) : '');
      setBlockId(prefill.blockId);
      setPaidBy(activeMember);
      onClearPrefill();
    }
  }, [activeMember, onClearPrefill, prefill]);

  const summary = useMemo(() => calculateExpenseSummary(expenses), [expenses]);

  const handleAddTicket = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!description.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) return;

    addExpense({
      description: description.trim(),
      amountUsd: Math.round(numericAmount * 100) / 100,
      paidBy,
      blockId,
      dateIso,
      note: note.trim() || undefined,
    });

    setDescription('');
    setAmount('');
    setNote('');
  };

  const handleCopyWhatsapp = async () => {
    const text = buildWhatsappSettlementText(expenses);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      showToast('Resumen copiado para pegar en WhatsApp');
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      showToast('No se pudo copiar automáticamente');
    }
  };

  const getBlockLabel = (id: string) => {
    const found = blocks.find((b) => b.id === id);
    return found ? found.name : 'Compra general';
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              División equitativa en 4 partes iguales · 25% Lorena · 25% Celia · 25% Máximo · 25% Renato
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Caja Común y Saldos (USD)
            </h1>
          </div>

          <button
            type="button"
            onClick={handleCopyWhatsapp}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {copiedSummary ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            {copiedSummary ? 'Copiado para WhatsApp' : 'Copiar resumen WhatsApp'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Total gastado</p>
            <p className="font-mono tabular-nums text-xl sm:text-3xl font-bold text-slate-900 mt-0.5">
              {formatUsd(summary.totalUsd)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Cuota por persona (25%)</p>
            <p className="font-mono tabular-nums text-xl sm:text-3xl font-bold text-[#0057B8] mt-0.5">
              {formatUsd(summary.perPersonUsd)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Tickets cargados</p>
            <p className="font-mono tabular-nums text-xl sm:text-3xl font-bold text-slate-900 mt-0.5">
              {expenses.length}
            </p>
          </div>
        </div>
      </section>

      {/* 4 Traveler Balance Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summary.balances.map((b) => {
          const style = MEMBER_STYLES[b.member];
          const isPositive = b.netUsd > 0.01;
          const isNegative = b.netUsd < -0.01;
          return (
            <div
              key={b.member}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`w-10 h-10 rounded-full ${style.bg} text-white text-sm font-bold flex items-center justify-center shrink-0`}
                >
                  {style.initial}
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {b.member}
                  </h2>
                  <p className="text-xs text-slate-500">25% del total</p>
                </div>
              </div>

              <div className="space-y-1 text-xs pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Pagó</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatUsd(b.paidUsd)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Le corresponde</span>
                  <span className="font-mono tabular-nums font-medium text-slate-600">
                    {formatUsd(b.shareUsd)}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  {isPositive ? 'A favor' : isNegative ? 'Debe transferir' : 'Estado'}
                </span>
                <span
                  className={`font-mono tabular-nums text-sm font-bold ${
                    isPositive
                      ? 'text-emerald-700'
                      : isNegative
                        ? 'text-rose-700'
                        : 'text-slate-600'
                  }`}
                >
                  {isPositive
                    ? `+${formatUsd(b.netUsd)}`
                    : isNegative
                      ? `-${formatUsd(Math.abs(b.netUsd))}`
                      : 'Al día'}
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Main Split: Register Ticket Form + Settlements & History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#0057B8]" />
            Registrar ticket de compra
          </h2>

          <form onSubmit={handleAddTicket} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                ¿Quién pagó este ticket?
              </label>
              <div className="grid grid-cols-2 gap-2">
                {GROUP_MEMBERS.map((member) => {
                  const style = MEMBER_STYLES[member];
                  const selected = paidBy === member;
                  return (
                    <button
                      key={member}
                      type="button"
                      onClick={() => setPaidBy(member)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                        selected
                          ? 'border-[#0057B8] bg-sky-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full ${style.bg} text-white text-xs font-bold flex items-center justify-center shrink-0`}
                      >
                        {style.initial}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {member}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Descripción del ticket
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej: Walmart Supercenter Kissimmee — Compra 1"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Monto total (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="84.50"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Fecha
                </label>
                <input
                  type="date"
                  required
                  value={dateIso}
                  onChange={(e) => setDateIso(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                />
              </div>
            </div>

            {Number(amount) > 0 && (
              <p className="text-xs text-[#0057B8] font-medium">
                División automática: cada uno paga{' '}
                <span className="font-mono tabular-nums font-bold">
                  {formatUsd(Number(amount) / 4)} USD
                </span>
              </p>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Bloque de compra
              </label>
              <select
                value={blockId}
                onChange={(e) => setBlockId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                <option value="general">Compra general / Extra</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Nota opcional
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: Incluye Uber de vuelta o snacks de Universal"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] transition-colors inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Registrar ticket en Caja Común
            </button>
          </form>
        </section>

        {/* Right: Exact Transfers + Ticket History */}
        <div className="lg:col-span-7 space-y-5">
          {/* Settlement Plan */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Cómo saldar cuentas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Transferencias mínimas exactas en USD para quedar todos en $0.00.
              </p>
            </div>

            {summary.transfers.length === 0 ? (
              <p className="text-sm text-emerald-700 font-medium py-2">
                Todas las cuentas están saldadas entre Lorena, Celia, Máximo y Renato.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {summary.transfers.map((t, idx) => {
                  const fromStyle = MEMBER_STYLES[t.from];
                  const toStyle = MEMBER_STYLES[t.to];
                  return (
                    <li
                      key={`${t.from}-${t.to}-${idx}`}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full ${fromStyle.bg} text-white text-xs font-bold flex items-center justify-center shrink-0`}
                        >
                          {fromStyle.initial}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {t.from}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        <span
                          className={`w-8 h-8 rounded-full ${toStyle.bg} text-white text-xs font-bold flex items-center justify-center shrink-0`}
                        >
                          {toStyle.initial}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {t.to}
                        </span>
                      </div>

                      <span className="font-mono tabular-nums text-base font-bold text-slate-900 shrink-0">
                        {formatUsd(t.amountUsd)} USD
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Ticket History */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Historial de tickets ({expenses.length})
            </h2>

            {expenses.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">
                Todavía no cargaron tickets de Walmart.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {expenses.map((ticket) => {
                  const payerStyle = MEMBER_STYLES[ticket.paidBy];
                  return (
                    <li
                      key={ticket.id}
                      className="py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-full ${payerStyle.bg} text-white text-sm font-bold flex items-center justify-center shrink-0 mt-0.5`}
                        >
                          {payerStyle.initial}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {ticket.description}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Pagó <span className="font-semibold text-slate-700">{ticket.paidBy}</span> ·{' '}
                            {getBlockLabel(ticket.blockId)} · {ticket.dateIso}
                          </p>
                          {ticket.note && (
                            <p className="text-xs text-slate-500 mt-0.5">{ticket.note}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <p className="font-mono tabular-nums text-sm font-bold text-slate-900">
                            {formatUsd(ticket.amountUsd)}
                          </p>
                          <p className="font-mono tabular-nums text-[11px] text-slate-500">
                            {formatUsd(ticket.amountUsd / 4)} c/u
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Eliminar ticket ${ticket.description}`}
                          onClick={() => deleteExpense(ticket.id)}
                          className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
