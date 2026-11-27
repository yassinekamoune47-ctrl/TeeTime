export const featureFlags = {
  shop: false,
  clubs: false,
  reservations: false,
  memberships: false,
  planning: false,
  competitions: false,
  campus: false,
  dashboards: false,
  notifications: false,
  testData: false,
  leCercle: import.meta.env?.VITE_LE_CERCLE_ENABLED === 'true',
} as const satisfies Record<string, boolean>;

export type Feature = keyof typeof featureFlags;
