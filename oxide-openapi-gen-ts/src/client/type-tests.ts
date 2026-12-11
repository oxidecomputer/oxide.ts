/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import type { OpenAPIV3 } from "openapi-types";
import { initIO } from "../io";
import { getSchemaEdges, getSortedSchemas } from "./base";
import fs from "node:fs";
import path from "node:path";

export async function generateTypeTests(
  spec: OpenAPIV3.Document,
  destDir: string,
) {
  if (!spec.components) return;

  const outFile = path.resolve(destDir, "type-test.ts");
  const out = fs.createWriteStream(outFile, { flags: "w" });
  const io = initIO(out);
  const { w } = io;

  const schemaNames = getSortedSchemas(spec).filter((name) => name !== "Error");

  // Whether a schema or one it references has a default. A property called
  // "default" also matches '"default":', which only downgrades that schema to
  // Extends.
  const edges = getSchemaEdges(spec);
  const hasDefault = (name: string, seen = new Set<string>()): boolean => {
    if (seen.has(name)) return false;
    seen.add(name);
    return (
      JSON.stringify(spec.components!.schemas![name]).includes('"default":') ||
      (edges.get(name) ?? []).some((ref) => hasDefault(ref, seen))
    );
  };

  w(`
    import { type z } from "zod";
    import { assert, type Equals, type Extends } from "tsafe"
    import type * as A from "./Api"
    import type * as V from "./validate"
  `);

  const inferred = (name: string) => `z.infer<typeof V.${name}>`;
  for (const name of schemaNames.filter((name) => !hasDefault(name))) {
    w(`assert<Equals<A.${name}, ${inferred(name)}>>();`);
  }

  w(`
// Each of these schemas, or one it references, has a default. A field with a
// default is optional in the API type but required in the validator's output
// (z.infer) because Zod fills it in. Extends checks that the validator's
// output is assignable to the API type. Unlike Equals, it still passes if
// the validator is stricter than the API type.`);
  for (const name of schemaNames.filter((name) => hasDefault(name))) {
    w(`assert<Extends<${inferred(name)}, A.${name}>>();`);
  }
  await io.end();
}
