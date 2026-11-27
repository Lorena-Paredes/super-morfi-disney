import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Plus,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { formatUsd } from '../lib/calculations';
import { MEMBER_STYLES } from '../data/initialData';
import {
  AISLE_SECTORS,
  AisleSector,
  GROUP_MEMBERS,
  GroupMember,
} from '../types';

export const CravingsView: React.FC = () => {
  const {
    cravings,
    blocks,
    activeBlockId,
    activeMember,
    addCraving,
    toggleCravingVote,
    moveCravingToShoppingList,
    deleteCraving,
  } = useAppStore();

  const [nameEs, setNameEs] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [price, setPrice] = useState('');
  const [sector, setSector] = useState<AisleSector>('Snacks y Bebidas');
  const [suggestedBy, setSuggestedBy] = useState<GroupMember>(activeMember);
  const [note, setNote] = useState('');
  const [targetBlockId, setTargetBlockId] = useState<string>(activeBlockId);

  const pendingCravings = useMemo(
    () => cravings.filter((c) => !c.movedToList),
    [cravings]
  );
  const movedCravings = useMemo(
    () => cravings.filter((c) => c.movedToList),
    [cravings]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEs.trim()) return;
    addCraving({
      nameEs: nameEs.trim(),
      nameEn: nameEn.trim() || nameEs.trim(),
      estimatedPriceUsd: Math.max(0, parseFloat(price) || 0),
      sector,
      suggestedBy,
      note: note.trim() || undefined,
    });
    setNameEs('');
    setNameEn('');
    setPrice('');
    setNote('');
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-1.5">
        <p className="text-xs font-medium text-slate-500">
          Ideas antes de pedir el Uber a Walmart · Lorena, Celia, Máximo y Renato
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Buzón de Antojos e Ideas
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          Anotá cualquier gusto, snack, bebida o ingrediente que se les ocurra en el viaje y pasalo a la lista de compras con un toque.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Fast Entry Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-slate-900 mb-4">
            Anotar un antojo o idea
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                ¿Quién lo sugiere?
              </label>
              <div className="grid grid-cols-2 gap-2">
                {GROUP_MEMBERS.map((member) => {
                  const style = MEMBER_STYLES[member];
                  const selected = suggestedBy === member;
                  return (
                    <button
                      key={member}
                      type="button"
                      onClick={() => setSuggestedBy(member)}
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
                ¿Qué se te ocurrió? (Español)
              </label>
              <input
                type="text"
                required
                value={nameEs}
                onChange={(e) => setNameEs(e.target.value)}
                placeholder="Ej: Galletitas Oreo, Jugo de naranja, Helado..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Nombre en inglés para Walmart (opcional)
              </label>
              <input
                type="text"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Ej: Oreo Cookies / 100% Pure Orange Juice"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Precio aprox. (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="3.50"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Sector del súper
                </label>
                <select
                  value={sector}
                  onChange={(e) => setSector(e.target.value as AisleSector)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                >
                  {AISLE_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Comentario breve (opcional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: Para compartir a la vuelta de Universal"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] transition-colors inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Sumar al buzón
            </button>
          </form>
        </section>

        {/* Right: Pending & Already Moved Cravings */}
        <section className="lg:col-span-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Pendientes de decidir ({pendingCravings.length})
            </h2>
            <div className="flex items-center gap-2">
              <label htmlFor="craving-target-block" className="text-xs text-slate-500 whitespace-nowrap">
                Enviar a:
              </label>
              <select
                id="craving-target-block"
                value={targetBlockId}
                onChange={(e) => setTargetBlockId(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800"
              >
                {blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                <option value="general">Sueltos / General</option>
              </select>
            </div>
          </div>

          {pendingCravings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-900">
                No hay antojos pendientes
              </p>
              <p className="text-xs text-slate-500">
                Todo lo anotado ya se pasó a la lista del súper o está listo para nuevas ideas.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingCravings.map((craving) => {
                const authorStyle = MEMBER_STYLES[craving.suggestedBy];
                const votedByMe = craving.votes.includes(activeMember);
                return (
                  <article
                    key={craving.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-full ${authorStyle.bg} text-white text-sm font-bold flex items-center justify-center shrink-0 mt-0.5`}
                        >
                          {authorStyle.initial}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500">
                            Sugirió <span className="font-semibold text-slate-800">{craving.suggestedBy}</span> · {craving.sector}
                          </p>
                          <h3 className="text-base font-bold text-slate-900 leading-snug mt-0.5">
                            {craving.nameEs}
                          </h3>
                          {craving.nameEn && craving.nameEn !== craving.nameEs && (
                            <p className="text-xs font-medium text-[#0057B8] mt-0.5">
                              {craving.nameEn}
                            </p>
                          )}
                          {craving.note && (
                            <p className="text-xs text-slate-600 mt-1">{craving.note}</p>
                          )}
                        </div>
                      </div>

                      {craving.estimatedPriceUsd > 0 && (
                        <span className="font-mono tabular-nums text-base font-bold text-slate-900 shrink-0">
                          {formatUsd(craving.estimatedPriceUsd)}
                        </span>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCravingVote(craving.id)}
                          className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                            votedByMe
                              ? 'bg-sky-50 border-sky-300 text-[#0057B8]'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          Me sumo ({craving.votes.length})
                        </button>
                        <span className="text-xs text-slate-500 hidden sm:inline">
                          {craving.votes.join(', ')}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Borrar ${craving.nameEs}`}
                          onClick={() => deleteCraving(craving.id)}
                          className="min-h-[42px] min-w-[42px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            moveCravingToShoppingList(craving.id, targetBlockId)
                          }
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          Pasar a la Lista
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {movedCravings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-500">
                Ya pasados a la Lista del Súper ({movedCravings.length})
              </h3>
              <ul className="divide-y divide-slate-100">
                {movedCravings.map((c) => (
                  <li
                    key={c.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-medium text-slate-700 truncate">
                        {c.nameEs}
                      </span>
                      <span className="text-slate-400 shrink-0">· {c.suggestedBy}</span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Eliminar historial de ${c.nameEs}`}
                      onClick={() => deleteCraving(c.id)}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
