import React, { useState } from 'react';
import {
  Cloud,
  CloudOff,
  RefreshCw,
  RotateCcw,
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
    isCloudSynced,
    syncBusy,
    syncError,
    firebaseProjectId,
    retryCloudSync,
    resetDemoData,
  } = useAppStore();

  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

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
                    ? 'Conectado en vivo con Firestore. Lo que tildes en Walmart, antojos o gastos se actualiza al instante en los 4 celulares.'
                    : 'Respaldo local activo en este dispositivo. Apenas haya conexión se sincroniza automáticamente con el grupo.'}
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

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">Proyecto Firebase</span>
                <span className="font-mono font-semibold text-slate-900">
                  {firebaseProjectId}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">Respaldo sin conexión</span>
                <span className="font-medium text-emerald-700">
                  Activo (localStorage)
                </span>
              </div>
              {!isCloudSynced && (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => void retryCloudSync()}
                  className="w-full min-h-[44px] mt-1 px-4 py-2.5 rounded-xl bg-[#0057B8] text-white text-xs font-semibold hover:bg-[#004494] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                >
                  <RefreshCw className={`w-4 h-4 ${syncBusy ? 'animate-spin' : ''}`} />
                  {syncBusy ? 'Conectando...' : 'Reintentar sincronización'}
                </button>
              )}
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* 3. Reset helper */}
          <section className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-700">
                Restaurar catálogo y bloques de ejemplo
              </p>
              <p className="text-xs text-slate-500">
                Vuelve a cargar los 38 productos base de Walmart y las Compras 1, 2 y 3 (11 días).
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
