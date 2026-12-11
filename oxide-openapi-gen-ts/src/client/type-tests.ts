/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import type { OpenAPIV3 } from "openapi-types";
import { initIO } from "../io";
import { getSortedSchemas } from "./base";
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

  w(`
    import { type z } from "zod";
    import { assert, type Extends } from "tsafe"
    import type * as A from "./Api"
    import type * as V from "./validate"
  `);

  for (const name of schemaNames) {
    const schema = spec.components.schemas![name];
    if (!schema) continue;

    // Check that the validator's output type is assignable to the API type.
    // The two are not always equal: a field with a default is optional in the
    // API type but required in z.infer. This check still passes if the
    // validator is stricter than the API type.
    w(`assert<Extends<z.infer<typeof V.${name}>, A.${name}>>();`);
  }
  await io.end();
}
