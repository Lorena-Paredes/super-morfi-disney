import {
  ExpenseTicket,
  GROUP_MEMBERS,
  GroupMember,
  MemberBalance,
  SettlementTransfer,
  ShoppingBlock,
  ShoppingListItem,
} from '../types';

export function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getEffectivePrice(item: {
  priceUsd: number;
  isRollback?: boolean;
  rollbackPriceUsd?: number;
}): number {
  if (
    item.isRollback &&
    typeof item.rollbackPriceUsd === 'number' &&
    !Number.isNaN(item.rollbackPriceUsd) &&
    item.rollbackPriceUsd >= 0
  ) {
    return round2(item.rollbackPriceUsd);
  }
  return round2(Number(item.priceUsd) || 0);
}

export function getRollbackSavings(item: {
  priceUsd: number;
  isRollback?: boolean;
  rollbackPriceUsd?: number;
}): number {
  if (!item.isRollback) return 0;
  const base = round2(Number(item.priceUsd) || 0);
  const effective = getEffectivePrice(item);
  return effective < base ? round2(base - effective) : 0;
}

/**
 * Calculates exact 4-way equal split (25% each: Lorena, Celia, Máximo, Renato)
 * and computes minimal settlement transfers.
 */
export function calculateExpenseSummary(expenses: ExpenseTicket[]): {
  totalUsd: number;
  perPersonUsd: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
} {
  const totalUsd = round2(expenses.reduce((sum, e) => sum + (Number(e.amountUsd) || 0), 0));
  const perPersonUsd = round2(totalUsd / GROUP_MEMBERS.length);

  const paidByMember: Record<GroupMember, number> = {
    Lorena: 0,
    Celia: 0,
    Máximo: 0,
    Renato: 0,
  };

  for (const exp of expenses) {
    if (exp.paidBy in paidByMember) {
      paidByMember[exp.paidBy] = round2(paidByMember[exp.paidBy] + (Number(exp.amountUsd) || 0));
    }
  }

  const balances: MemberBalance[] = GROUP_MEMBERS.map((member) => {
    const paidUsd = paidByMember[member];
    const netUsd = round2(paidUsd - perPersonUsd);
    return {
      member,
      paidUsd,
      shareUsd: perPersonUsd,
      netUsd,
    };
  });

  // Minimal transfers greedy matcher
  const creditors = balances
    .filter((b) => b.netUsd > 0.01)
    .map((b) => ({ member: b.member, amount: b.netUsd }))
    .sort((a, b) => b.amount - a.amount);

  const debtors = balances
    .filter((b) => b.netUsd < -0.01)
    .map((b) => ({ member: b.member, amount: Math.abs(b.netUsd) }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amount = round2(Math.min(debtor.amount, creditor.amount));

    if (amount >= 0.01) {
      transfers.push({
        from: debtor.member,
        to: creditor.member,
        amountUsd: amount,
      });
    }

    debtor.amount = round2(debtor.amount - amount);
    creditor.amount = round2(creditor.amount - amount);

    if (debtor.amount < 0.01) i++;
    if (creditor.amount < 0.01) j++;
  }

  return { totalUsd, perPersonUsd, balances, transfers };
}

/**
 * Computes block totals and aggregates all planned meals in a block into
 * consolidated shopping list items so the group avoids duplicate buys & waste.
 */
export function aggregateBlockItems(
  block: ShoppingBlock,
  addedBy: GroupMember
): {
  estimatedTotalUsd: number;
  perPersonUsd: number;
  totalUnits: number;
  consolidatedItems: Omit<ShoppingListItem, 'id'>[];
} {
  const byKey = new Map<string, Omit<ShoppingListItem, 'id'>>();

  for (const day of block.days) {
    const allMeals = [...day.breakfast, ...day.parkSnacks, ...day.dinner];
    for (const meal of allMeals) {
      const key = meal.catalogItemId || `${meal.nameEs}::${meal.nameEn}`;
      const existing = byKey.get(key);
      if (existing) {
        existing.qty += meal.qty;
      } else {
        byKey.set(key, {
          blockId: block.id,
          catalogItemId: meal.catalogItemId,
          nameEs: meal.nameEs,
          nameEn: meal.nameEn,
          sector: meal.sector,
          priceUsd: meal.priceUsd,
          qty: meal.qty,
          checked: false,
          lorenaSafe: meal.lorenaSafe,
          storage: meal.storage,
          unitNote: meal.unitNote,
          yieldLabel: meal.yieldLabel,
          addedBy,
          note: `Planificado en ${block.name}`,
        });
      }
    }
  }

  const consolidatedItems = Array.from(byKey.values());
  const estimatedTotalUsd = round2(
    consolidatedItems.reduce((sum, item) => sum + item.priceUsd * item.qty, 0)
  );
  const perPersonUsd = round2(estimatedTotalUsd / GROUP_MEMBERS.length);
  const totalUnits = consolidatedItems.reduce((sum, item) => sum + item.qty, 0);

  return {
    estimatedTotalUsd,
    perPersonUsd,
    totalUnits,
    consolidatedItems,
  };
}

export function buildWhatsappSettlementText(
  expenses: ExpenseTicket[]
): string {
  const { totalUsd, perPersonUsd, balances, transfers } = calculateExpenseSummary(expenses);
  const lines = [
    'Súper & Morfi Disney (Celia, Máximo, Renato y Lorena) - Caja Común',
    `Total gastado: ${formatUsd(totalUsd)} USD`,
    `Cuota por persona (25%): ${formatUsd(perPersonUsd)} USD`,
    '',
    'Saldos:',
    ...balances.map((b) => {
      const sign = b.netUsd > 0.01 ? `+${formatUsd(b.netUsd)} a favor` : b.netUsd < -0.01 ? `-${formatUsd(Math.abs(b.netUsd))} debe` : 'Al día';
      return `- ${b.member}: pagó ${formatUsd(b.paidUsd)} (${sign})`;
    }),
  ];

  if (transfers.length > 0) {
    lines.push('', 'Para saldar cuentas:');
    for (const t of transfers) {
      lines.push(`- ${t.from} transfiere ${formatUsd(t.amountUsd)} USD a ${t.to}`);
    }
  } else {
    lines.push('', 'Todos están al día.');
  }

  return lines.join('\n');
}
