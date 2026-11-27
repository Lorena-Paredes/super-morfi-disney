/**
 * Phase 0 Security Rules Specification Test Harness
 * Verifies that all "Dirty Dozen" adversarial payloads are rejected by firestore.rules.
 * Run against Firebase Local Emulator Suite when @firebase/rules-unit-testing is configured.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  pillar: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoof',
    pillar: 'Verified Users',
    operation: 'create',
    path: 'households/orlando-1',
    auth: { uid: 'uidA', email_verified: false },
    payload: {
      name: 'Depto Orlando',
      ownerId: 'uidA',
      joinCode: 'ORLANDO4',
      memberUids: ['uidA']
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Shadow / Ghost Field Injection',
    pillar: 'Validation Blueprints',
    operation: 'create',
    path: 'households/orlando-1',
    auth: { uid: 'uidA', email_verified: true },
    payload: {
      name: 'Depto Orlando',
      ownerId: 'uidA',
      joinCode: 'ORLANDO4',
      memberUids: ['uidA'],
      isAdmin: true
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Owner Identity Spoofing',
    pillar: 'Identity Integrity',
    operation: 'create',
    path: 'households/orlando-1',
    auth: { uid: 'uidA', email_verified: true },
    payload: {
      name: 'Depto Orlando',
      ownerId: 'uidVictim',
      joinCode: 'ORLANDO4',
      memberUids: ['uidA']
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Path ID Poisoning',
    pillar: 'Path Variable Hardening',
    operation: 'create',
    path: 'households/bad$id!with*symbols',
    auth: { uid: 'uidA', email_verified: true },
    payload: {
      name: 'Depto Orlando',
      ownerId: 'uidA',
      joinCode: 'ORLANDO4',
      memberUids: ['uidA']
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Client Timestamp Forgery',
    pillar: 'Temporal Integrity',
    operation: 'create',
    path: 'households/orlando-1',
    auth: { uid: 'uidA', email_verified: true },
    payload: {
      name: 'Depto Orlando',
      ownerId: 'uidA',
      joinCode: 'ORLANDO4',
      memberUids: ['uidA'],
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'JoinCode Collection Enumeration',
    pillar: 'Secure List Queries',
    operation: 'list',
    path: 'joinCodes',
    auth: { uid: 'uidA', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Unauthorized Join Without Matching Code',
    pillar: 'Tiered Identity Logic',
    operation: 'update',
    path: 'households/orlando-1',
    auth: { uid: 'uidOutsider', email_verified: true },
    payload: {
      joinCode: 'WRONG999',
      memberUids: ['uidA', 'uidOutsider']
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Member List Eviction Attack',
    pillar: 'Tiered Identity Logic',
    operation: 'update',
    path: 'households/orlando-1',
    auth: { uid: 'uidOutsider', email_verified: true },
    payload: {
      memberUids: ['uidOutsider']
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Cross-User Profile Read',
    pillar: 'PII Isolation',
    operation: 'get',
    path: 'users/uidVictim',
    auth: { uid: 'uidAttacker', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Self-Assigned Owner Role Escalation',
    pillar: 'Master Gate & RBAC',
    operation: 'create',
    path: 'households/orlando-1/members/uidB',
    auth: { uid: 'uidB', email_verified: true },
    payload: {
      uid: 'uidB',
      householdId: 'orlando-1',
      groupMember: 'Celia',
      role: 'owner'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Oversized Array Denial of Wallet',
    pillar: 'Total Array Guarding',
    operation: 'update',
    path: 'households/orlando-1/modules/shopping',
    auth: { uid: 'uidA', email_verified: true },
    payload: {
      items: Array.from({ length: 200 }, (_, i) => ({ id: `i-${i}` })),
      updatedBy: 'uidA'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Immutability & Type Value Poisoning',
    pillar: 'Anti-Update-Gap',
    operation: 'update',
    path: 'households/orlando-1/modules/shopping',
    auth: { uid: 'uidA', email_verified: true },
    payload: {
      householdId: 'other-household',
      items: 'not-a-list',
      updatedBy: 'uidA'
    },
    expected: 'PERMISSION_DENIED'
  }
];
