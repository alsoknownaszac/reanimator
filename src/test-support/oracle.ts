/**
 * Shared HyperFormula configuration for test oracles
 * Uses Excel 1900 compatibility mode (including fake leap year)
 */
export const ORACLE_CONFIG = {
  licenseKey: 'gpl-v3' as const,
  leapYear1900: true,
  nullDate: { year: 1899, month: 12, day: 30 }, // Excel epoch
};
