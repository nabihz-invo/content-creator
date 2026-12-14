// Types for company-scope.mjs (used by the TypeScript workers).
export class CompanyScopeError extends Error {}
export const CONTENT_DIR: string;
export function assertSlug(slug: unknown): string;
export function assertCompanyId(id: unknown): string;
export function brandSlug(name: string): string;
export function companyRoot(slug: string, contentDir?: string): string;
export function assertInsideCompany(slug: string, p: string, contentDir?: string): string;
export function r2Key(companyId: string, ...parts: string[]): string;
export function assertR2Key(companyId: string, key: string): string;
export function assertSameCompany<T>(expectedCompanyId: string, record: T, what?: string): T;
export function foreignReferences(
  html: string,
  scope: { companyId: string; slug: string },
): { ref: string; reason: string }[];
