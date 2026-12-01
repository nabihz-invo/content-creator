/**
 * Creative source on this PC (ADR-0012, replaces the Git store of ADR-0002): each version is a
 * folder in the company's own area, content/clients/<slug>/creatives/<project_id>/v<version>/.
 * The database keeps that path and the tree hash; renders reload the folder and refuse it when the
 * hash no longer matches the approved one. Every path goes through the company guard (P8-T08), so a
 * version is never written to or read from another company's folder.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import {
  assertInsideCompany,
  assertSlug,
  CONTENT_DIR,
} from "../../../scripts/lib/company-scope.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^clients\/([a-z0-9][a-z0-9-]{1,39})\/creatives\/([0-9a-f-]{36})\/v([1-9][0-9]*)$/;

export interface SaveResult {
  /** Relative to content/: clients/<slug>/creatives/<project_id>/v<n>. Stored as source_path. */
  path: string;
}

export interface SourceStore {
  save(input: {
    files: string[];
    sourceDir: string;
    companySlug: string;
    projectId: string;
    version: number;
  }): Promise<SaveResult>;
  load(input: { path: string; dest: string }): Promise<void>;
}

/** clients/<slug>/creatives/<project>/v<n>, checked. */
export function versionPath(companySlug: string, projectId: string, version: number): string {
  assertSlug(companySlug);
  if (!UUID.test(projectId)) throw new Error(`not a project id: ${projectId}`);
  if (!Number.isInteger(version) || version < 1) throw new Error(`bad version: ${version}`);
  return `clients/${companySlug}/creatives/${projectId.toLowerCase()}/v${version}`;
}

/** Absolute folder of a stored path, refusing anything outside its company's folder. */
function resolveVersion(contentDir: string, path: string): string {
  const m = PATH.exec(path);
  if (!m) throw new Error(`not a creative source path: ${path}`);
  const slug = m[1]!;
  return assertInsideCompany(slug, path.slice(`clients/${slug}/`.length), contentDir);
}

export function localSourceStore(contentDir: string = CONTENT_DIR): SourceStore {
  return {
    async save({ files, sourceDir, companySlug, projectId, version }) {
      const path = versionPath(companySlug, projectId, version);
      const dest = resolveVersion(contentDir, path);
      // Written next to the target, then swapped in, so a crash never leaves half a version. A
      // folder already there is a failed earlier attempt at this version (the database never
      // reuses a saved version number), so it is replaced.
      const tmp = `${dest}.tmp-${process.pid}-${Date.now()}`;
      mkdirSync(tmp, { recursive: true });
      try {
        for (const f of files) {
          const target = join(tmp, f);
          if (!target.startsWith(tmp + sep)) throw new Error(`file outside the version: ${f}`);
          mkdirSync(dirname(target), { recursive: true });
          cpSync(join(sourceDir, f), target);
        }
        rmSync(dest, { recursive: true, force: true });
        renameSync(tmp, dest);
      } catch (err) {
        rmSync(tmp, { recursive: true, force: true });
        throw err;
      }
      return { path };
    },

    async load({ path, dest }) {
      const src = resolveVersion(contentDir, path);
      if (!existsSync(src)) throw new Error(`creative source is missing on this PC: ${path}`);
      mkdirSync(dest, { recursive: true });
      for (const f of readdirSync(src)) cpSync(join(src, f), join(dest, f), { recursive: true });
    },
  };
}
