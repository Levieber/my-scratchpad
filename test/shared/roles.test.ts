import { describe, expect, test } from "bun:test";

import { hasRole, KIND, roleTag, ROLES, withRoles } from "@/modules/access/domain/roles";
import type { PropertyUse } from "@/modules/properties/domain/properties";

describe("access/roles", () => {
  test("a role is the kind property's value", () => {
    expect(roleTag("space")).toBe("kind:space");
    expect(hasRole(["kind:space"], "space")).toBe(true);
    expect(hasRole(["space", "kind:records"], "space")).toBe(false);
  });

  test("kind is always suggested, with every role", () => {
    const [only] = withRoles([]);
    expect(only).toMatchObject({ name: KIND, types: ["text"], notes: 0 });
    expect(only!.values.map((v) => v.value)).toEqual([...ROLES]);
  });

  test("a kind already in use keeps its counts and other values", () => {
    const status: PropertyUse = { name: "status", types: ["text"], notes: 2, values: [] };
    const kind: PropertyUse = {
      name: KIND,
      types: ["text"],
      notes: 5,
      values: [
        { value: "space", count: 3 },
        { value: "other", count: 2 },
      ],
    };
    const merged = withRoles([kind, status]);
    expect(merged.map((p) => p.name)).toEqual(["status", KIND]);
    expect(merged[1]).toMatchObject({ notes: 5 });
    expect(merged[1]!.values).toEqual([
      { value: "space", count: 3 },
      { value: "records", count: 0 },
      { value: "template", count: 0 },
      { value: "other", count: 2 },
    ]);
  });

  test("a template is a role a person can pick", () => {
    expect(ROLES).toContain("template");
    expect(roleTag("template")).toBe("kind:template");
  });

  test("a page of records is a role a person can pick", () => {
    expect(ROLES).toContain("records");
    expect(roleTag("records")).toBe("kind:records");
  });
});

describe("withRoles types", () => {
  test("a kind used as another type keeps it", () => {
    const kind: PropertyUse = { name: KIND, types: ["number"], notes: 1, values: [] };
    expect(withRoles([kind])[0]!.types).toEqual(["number"]);
  });
});
