export type GroupMember = 'Lorena' | 'Celia' | 'Máximo' | 'Renato';

export const GROUP_MEMBERS: GroupMember[] = ['Lorena', 'Celia', 'Máximo', 'Renato'];

export type CatalogCategory =
  | 'Cenas Compartidas'
  | 'Carnes Rojas Grupo'
  | 'Viandas Individuales'
  | 'Desayunos'
  | 'Mochila Parques'
  | 'Ensaladas / Opciones Rápidas Lorena';

export const CATALOG_CATEGORIES: CatalogCategory[] = [
  'Cenas Compartidas',
  'Carnes Rojas Grupo',
  'Viandas Individuales',
  'Desayunos',
  'Mochila Parques',
  'Ensaladas / Opciones Rápidas Lorena',
];

export type AisleSector =
  | 'Platos Listos / Deli'
  | 'Carnes y Congelados'
  | 'Frutas y Verduras'
  | 'Lácteos y Huevos'
  | 'Panadería'
  | 'Snacks y Bebidas'
  | 'Despensa y Café'
  | 'Otros';

export const AISLE_SECTORS: AisleSector[] = [
  'Frutas y Verduras',
  'Platos Listos / Deli',
  'Carnes y Congelados',
  'Lácteos y Huevos',
  'Panadería',
  'Despensa y Café',
  'Snacks y Bebidas',
  'Otros',
];

export type StorageType = 'Heladera' | 'Freezer' | 'Despensa';

export type PrepMethod =
  | 'Microondas'
  | 'Horno tostador'
  | 'Hornallas'
  | 'Cafetera'
  | 'Listo para comer';

export type YieldLabel =
  | '1 porción (Individual)'
  | '2 a 3 porciones'
  | 'Rinde 4 porciones (Familiar)'
  | 'Rinde varios días / desayunos';

export const YIELD_LABELS: YieldLabel[] = [
  '1 porción (Individual)',
  '2 a 3 porciones',
  'Rinde 4 porciones (Familiar)',
  'Rinde varios días / desayunos',
];

export type ParkDestination = 'Disney' | 'Universal' | 'Libre / Compras';

export type MealMoment = 'breakfast' | 'parkSnacks' | 'dinner';

export interface CatalogItem {
  id: string;
  nameEs: string;
  nameEn: string;
  brand: 'Marketside' | 'Freshness Guaranteed' | 'Great Value' | 'Walmart / Varios';
  category: CatalogCategory;
  sector: AisleSector;
  priceUsd: number;
  isRollback?: boolean;
  rollbackPriceUsd?: number;
  unitNote: string;
  storage: StorageType;
  prep: PrepMethod;
  lorenaSafe: boolean;
  servings: number; // approx people or portions covered
  yieldLabel?: YieldLabel;
  suggestedCompanionIds?: string[];
  notes?: string;
}

export interface PlannedMealItem {
  id: string;
  catalogItemId?: string;
  nameEs: string;
  nameEn: string;
  priceUsd: number;
  qty: number;
  sector: AisleSector;
  lorenaSafe: boolean;
  storage: StorageType;
  prep: PrepMethod;
  unitNote?: string;
  yieldLabel?: YieldLabel;
}

export interface DayPlan {
  id: string;
  label: string; // e.g. "Día 1"
  park: ParkDestination;
  breakfast: PlannedMealItem[];
  parkSnacks: PlannedMealItem[];
  dinner: PlannedMealItem[];
}

export interface ShoppingBlock {
  id: string;
  name: string; // e.g. "Compra 1: Días 1 a 4"
  subtitle: string; // e.g. "Llegada + Magic Kingdom + Epcot"
  days: DayPlan[];
}

export interface ShoppingListItem {
  id: string;
  blockId: string; // block id or 'general'
  catalogItemId?: string;
  nameEs: string;
  nameEn: string;
  sector: AisleSector;
  priceUsd: number;
  isRollback?: boolean;
  rollbackPriceUsd?: number;
  qty: number;
  checked: boolean;
  lorenaSafe: boolean;
  storage?: StorageType;
  unitNote?: string;
  yieldLabel?: YieldLabel;
  addedBy: GroupMember;
  note?: string;
}

export interface CravingItem {
  id: string;
  nameEs: string;
  nameEn: string;
  estimatedPriceUsd: number;
  sector: AisleSector;
  suggestedBy: GroupMember;
  note?: string;
  votes: GroupMember[];
  movedToList: boolean;
  createdAtIso: string;
}

export interface ExpenseTicket {
  id: string;
  description: string;
  amountUsd: number;
  paidBy: GroupMember;
  blockId: string;
  dateIso: string; // YYYY-MM-DD
  note?: string;
}

export interface MemberBalance {
  member: GroupMember;
  paidUsd: number;
  shareUsd: number;
  netUsd: number; // positive = is owed money, negative = owes money
}

export interface SettlementTransfer {
  from: GroupMember;
  to: GroupMember;
  amountUsd: number;
}

export type AppTab = 'planner' | 'catalog' | 'shopping' | 'cravings' | 'expenses';
