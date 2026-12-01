/**
 * Report types
 */
import type { ProofResult } from '../prove/types.js';
import type { Finding } from '../detect/types.js';

export interface HealthReport {
  findings: Finding[];
}

export interface PackageContents {
  readme: string;
  packageJson: string;
  modelTs: string;
  serverTs: string;
  modelTestTs: string;
  proofJson: string;
  healthJson: string;
  license: string;
}
