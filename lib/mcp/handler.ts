import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { verifyToken } from "./auth";
import { INSTRUCTIONS, registerTools } from "./tools";

/**
 * The MCP server, over stateless Streamable HTTP. It accepts only bearer tokens and ignores
 * the browser's session cookie, so another website can't use a logged-in visitor to order.
 */
export const mcpHandler = withMcpAuth(
  createMcpHandler(registerTools, {
    serverInfo: { name: "twiggy", version: "1.0.0" },
    instructions: INSTRUCTIONS,
  }),
  verifyToken,
  { required: true },
);
