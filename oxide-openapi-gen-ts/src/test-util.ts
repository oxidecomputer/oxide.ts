/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { spawnSync } from "node:child_process";
import {
  readFileSync,
  existsSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { type OpenAPIV3 } from "openapi-types";
import { type ZodType } from "zod/v4";
import { generate } from "./generate";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Typecheck a single file with strict settings.
 */
export function typecheck(file: string): {
  status: number | null;
  output: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "typecheck-"));
  try {
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          target: "es2022",
          module: "esnext",
          moduleResolution: "bundler",
          lib: ["es2022", "dom", "dom.iterable"],
          // the file may live in a temp dir with no node_modules, so point
          // bare imports at ours
          paths: { "*": [join(__dirname, "../node_modules/*")] },
        },
        files: [file],
      }),
    );
    const tsc = join(__dirname, "../node_modules/.bin/tsc");
    const result = spawnSync(tsc, ["--project", dir], { encoding: "utf8" });
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Generate and import validators in a temporary directory owned by the caller. */
export async function generateTestValidators(
  spec: OpenAPIV3.Document,
  destDir: string,
): Promise<Record<string, ZodType>> {
  const specFile = join(destDir, "spec.json");
  writeFileSync(specFile, JSON.stringify(spec));
  await generate(specFile, destDir, {
    zod: true,
    msw: false,
    typetests: false,
  });
  return import(join(destDir, "validate.ts"));
}

/**
 * Gets the path to the cached OpenAPI spec file based on OMICRON_VERSION.
 *
 * @param omicronVersionPath - Path to the OMICRON_VERSION file
 * @returns The full path to the cached spec file in /tmp
 * @throws Error if the spec file doesn't exist
 */
export function getSpecFilePath(omicronVersionPath: string): string {
  // Use split("\n")[0] to match bash's `head -n 1` behavior
  const OMICRON_SHA = readFileSync(omicronVersionPath, "utf-8")
    .split("\n")[0]!
    .trim();
  const SPEC_CACHE_DIR = "/tmp/openapi-gen-ts-schemas";
  const SPEC_FILE = `${SPEC_CACHE_DIR}/${OMICRON_SHA}.json`;

  // Check if the spec file exists
  if (!existsSync(SPEC_FILE)) {
    throw new Error(
      `Spec file not found at ${SPEC_FILE}. ` +
        `Please run \`npm run pretest\` or \`../tools/gen.sh\` to download the spec file first.`,
    );
  }

  return SPEC_FILE;
}
