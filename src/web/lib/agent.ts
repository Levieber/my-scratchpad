import { createAgent, registerTools } from "@ui-sdk/react/agent";

import { actingAs } from "@/web/lib/api";

/** How the activity log names what an agent did through the page. */
export const BROWSER_AGENT = "browser-agent";

type Tool = { execute: (input: object, client?: unknown) => Promise<unknown> };
type ModelContext = { registerTool: (tool: Tool) => Promise<unknown> };

/**
 * Prototype (#90): the page's ui-sdk components as WebMCP tools (snapshot, query, act), for an agent
 * driving this browser. Its writes go through the same HTTP API, credited to BROWSER_AGENT; a step
 * on anything marked `data-agent-confirm` asks the person first.
 */
export function connectBrowserAgent(context: ModelContext) {
  const agent = createAgent({
    allow: (step) => (step.confirm ? window.confirm(step.confirm) : true),
  });
  // Every call the browser's agent makes runs through a tool's execute (registerTools doesn't go
  // through `agent.act`), so that is where its writes are credited to it.
  const register = context.registerTool.bind(context);
  context.registerTool = (tool) =>
    register({
      ...tool,
      execute: (input, client) => actingAs(BROWSER_AGENT, () => tool.execute(input, client)),
    });
  // The bridge's own allow above already asks the person; asking here too would ask twice.
  registerTools(agent, { allow: () => true });
}
