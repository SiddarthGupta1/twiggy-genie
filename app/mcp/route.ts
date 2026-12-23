import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { verifyToken } from "@/lib/mcp/auth";
import { INSTRUCTIONS, registerTools } from "@/lib/mcp/tools";

/**
 * The MCP endpoint, over stateless Streamable HTTP. It accepts only bearer tokens and ignores
 * the browser's session cookie, so another website can't use a logged-in visitor to order.
 */
const handler = withMcpAuth(
  createMcpHandler(registerTools, {
    serverInfo: { name: "twiggy", version: "1.0.0" },
    instructions: INSTRUCTIONS,
  }),
  verifyToken,
  { required: true },
);

export { handler as DELETE, handler as GET, handler as POST };
