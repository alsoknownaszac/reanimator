/**
 * Shared HyperFormula configuration for test oracles
 * Uses Excel 1900 compatibility mode (including fake leap year)
 * nullDate 1899-12-31 means DATE(1900,1,1) = serial 1 (Excel's convention)
 */
export const ORACLE_CONFIG = {
  licenseKey: 'gpl-v3' as const,
  leapYear1900: true,
  nullDate: { year: 1899, month: 12, day: 31 }, // Excel epoch
};
