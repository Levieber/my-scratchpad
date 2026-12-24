import { expect, test } from "bun:test";

import { readCollapsed } from "@/shared/ui/helpers/rail-groups";

test("the rail's collapsed groups read back, and anything else is every group open", () => {
  expect([...readCollapsed('["views","pages"]')]).toEqual(["views", "pages"]);
  expect([...readCollapsed('["views",3,"gone"]')]).toEqual(["views"]);
  for (const text of [null, "", "not json", "{}", "3"])
    expect([...readCollapsed(text)]).toEqual([]);
});
