import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Cloud,
  CloudOff,
  Lightbulb,
  Receipt,
  ShoppingCart,
  Store,
} from 'lucide-react';
import { AppProvider, useAppStore } from './lib/store';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PlannerView } from './components/PlannerView';
import { CatalogView } from './components/CatalogView';
import { ShoppingListView } from './components/ShoppingListView';
import { CravingsView } from './components/CravingsView';
import { ExpensePrefill, ExpensesView } from './components/ExpensesView';
import { SyncModal } from './components/SyncModal';
import { AppTab } from './types';

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'planner', label: 'Planificador', mobileLabel: 'Plan', icon: CalendarDays },
  { id: 'catalog', label: 'Catálogo', mobileLabel: 'Catálogo', icon: Store },
  { id: 'shopping', label: 'Súper', mobileLabel: 'Súper', icon: ShoppingCart },
  { id: 'cravings', label: 'Antojos', mobileLabel: 'Antojos', icon: Lightbulb },
  { id: 'expenses', label: 'Caja Común', mobileLabel: 'Caja', icon: Receipt },
];

const AppShell: React.FC = () => {
  const {
    activeMember,
    shoppingList,
    cravings,
    isCloudSynced,
    toastMessage,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<AppTab>('planner');
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [expensePrefill, setExpensePrefill] = useState<ExpensePrefill | null>(null);

  const pendingShoppingCount = useMemo(
    () => shoppingList.filter((i) => !i.checked).length,
    [shoppingList]
  );

  const pendingCravingsCount = useMemo(
    () => cravings.filter((c) => !c.movedToList).length,
    [cravings]
  );

  const handleRegisterTicketFromCart = (prefill: ExpensePrefill) => {
    setExpensePrefill(prefill);
    setActiveTab('expenses');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F7F9FA] text-slate-900 flex flex-col">
      {/* Top Bar Contract: Exact 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-15 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand icon + title & small group subtitle */}
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            className="flex items-center gap-2.5 shrink-0 text-left min-w-0"
          >
            <img
              src="/favicon.svg"
              alt="Ícono Súper & Morfi Disney"
              className="w-9 h-9 rounded-xl shrink-0 shadow-xs"
            />
            <div className="leading-tight min-w-0">
              <span className="block font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                Súper &amp; Morfi Disney
              </span>
              <span className="block text-[11px] font-medium text-slate-500 whitespace-nowrap">
                Celia, Máximo, Renato y Lorena
              </span>
            </div>
          </button>

          {/* Zone 2: 5 concise single-line desktop nav links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[#0057B8] text-[#0057B8] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {item.id === 'shopping' && pendingShoppingCount > 0
                    ? ` (${pendingShoppingCount})`
                    : ''}
                  {item.id === 'cravings' && pendingCravingsCount > 0
                    ? ` (${pendingCravingsCount})`
                    : ''}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (Traveler Profile + Firebase Sync) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {isCloudSynced ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-slate-300" />
              )}
              <span>{activeMember}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {activeTab === 'planner' && (
          <PlannerView onGoToShopping={() => setActiveTab('shopping')} />
        )}
        {activeTab === 'catalog' && (
          <CatalogView onGoToShopping={() => setActiveTab('shopping')} />
        )}
        {activeTab === 'shopping' && (
          <ShoppingListView
            onRegisterTicketFromCart={handleRegisterTicketFromCart}
          />
        )}
        {activeTab === 'cravings' && <CravingsView />}
        {activeTab === 'expenses' && (
          <ExpensesView
            prefill={expensePrefill}
            onClearPrefill={() => setExpensePrefill(null)}
          />
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between text-xs text-slate-500">
          <span>Súper &amp; Morfi Disney · Celebration Suites, Kissimmee</span>
          <span>Celia · Máximo · Renato · Lorena</span>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone, compact 64px) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeCount =
              item.id === 'shopping'
                ? pendingShoppingCount
                : item.id === 'cravings'
                  ? pendingCravingsCount
                  : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  isActive ? 'text-[#0057B8]' : 'text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {badgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#0057B8] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                      {badgeCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold mt-1 tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Floating Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg whitespace-nowrap max-w-[92vw] truncate"
        >
          {toastMessage}
        </div>
      )}

      {/* Profile & Firebase Real-Time Sync Modal */}
      <SyncModal open={syncModalOpen} onClose={() => setSyncModalOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
