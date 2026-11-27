import React, { useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  LogIn,
  LogOut,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { GROUP_MEMBERS } from '../types';
import { MEMBER_STYLES } from '../data/initialData';
import { useAppStore } from '../lib/store';

interface SyncModalProps {
  open: boolean;
  onClose: () => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({ open, onClose }) => {
  const {
    activeMember,
    setActiveMember,
    user,
    isCloudSynced,
    syncBusy,
    syncError,
    household,
    signInWithGoogle,
    signOutGoogle,
    joinHouseholdByCode,
    resetDemoData,
    showToast,
  } = useAppStore();

  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const handleCopyCode = async () => {
    if (!household?.joinCode) return;
    try {
      await navigator.clipboard.writeText(household.joinCode);
      setCopied(true);
      showToast('Código del depto copiado');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(`Código: ${household.joinCode}`);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInput.trim()) return;
    const ok = await joinHouseholdByCode(joinInput);
    if (ok) {
      setJoinInput('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Súper &amp; Morfi Disney
            </h2>
            <p className="text-xs text-slate-500">
              Celia, Máximo, Renato y Lorena · Perfil y sincronización
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 1. Who is using this phone */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              ¿Quién está usando este celular?
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {GROUP_MEMBERS.map((member) => {
                const style = MEMBER_STYLES[member];
                const selected = activeMember === member;
                return (
                  <button
                    key={member}
                    type="button"
                    onClick={() => setActiveMember(member)}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors flex items-center gap-3 ${
                      selected
                        ? 'border-[#0057B8] bg-sky-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-full ${style.bg} text-white font-semibold text-sm flex items-center justify-center shrink-0`}
                    >
                      {style.initial}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {member}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {style.roleNote}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* 2. Firebase Real-Time Sync */}
          <section className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Sincronización en tiempo real (Firebase)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {isCloudSynced
                    ? 'Conectado en vivo con Firestore. Lo que tildes en Walmart se actualiza al instante en los otros celulares.'
                    : 'Ahora estás usando respaldo automático en este dispositivo. Conectá Google para sincronizar los 4 celulares.'}
                </p>
              </div>
              <div className="shrink-0 text-slate-500 pt-0.5">
                {isCloudSynced ? (
                  <Cloud className="w-5 h-5 text-emerald-600" />
                ) : (
                  <CloudOff className="w-5 h-5 text-slate-400" />
                )}
              </div>
            </div>

            {syncError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {syncError}
              </div>
            )}

            {!user ? (
              <button
                type="button"
                disabled={syncBusy}
                onClick={signInWithGoogle}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0057B8] text-white text-sm font-semibold hover:bg-[#004494] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                {syncBusy ? 'Conectando...' : 'Conectar con Google para sincronizar'}
              </button>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">Cuenta conectada</p>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {user.displayName || user.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={signOutGoogle}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Salir
                    </button>
                  </div>

                  {household?.joinCode && (
                    <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          Código del depto para compartir con el grupo
                        </p>
                        <p className="font-mono text-base font-semibold text-slate-900 tracking-wide mt-0.5">
                          {household.joinCode}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {household.memberCount} {household.memberCount === 1 ? 'cuenta conectada' : 'cuentas conectadas'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copied ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Join another household via invite code */}
                <form onSubmit={handleJoinSubmit} className="space-y-2">
                  <label
                    htmlFor="join-code-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    ¿Ya te pasaron un código de grupo? Uníte acá:
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="join-code-input"
                      type="text"
                      value={joinInput}
                      onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                      placeholder="Ej: ORL-7K9P-2M4X"
                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#0057B8]"
                    />
                    <button
                      type="submit"
                      disabled={syncBusy || !joinInput.trim()}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Unirme
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* 3. Reset helper */}
          <section className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-700">
                Restaurar catálogo y bloques de ejemplo
              </p>
              <p className="text-xs text-slate-500">
                Vuelve a cargar los 36 productos base de Walmart y las Compras 1 y 2.
              </p>
            </div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1.5 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar
              </button>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData();
                    setConfirmReset(false);
                    onClose();
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-600"
                >
                  Cancelar
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
