import { createMCPClient } from "@ai-sdk/mcp";

type Connection = {
  url: string;
  token: string;
  /** Set to call an MCP server in this same process instead of over the network. */
  fetch?: (request: Request) => Promise<Response>;
};

/** Genie's connection to the Twiggy MCP server. It gets the same tools as any other client. */
export function connectTwiggy({ url, token, fetch }: Connection) {
  return createMCPClient({
    transport: {
      type: "http",
      url,
      headers: { Authorization: `Bearer ${token}` },
      ...(fetch && { fetch: (input, init) => fetch(new Request(input, init)) }),
    },
  });
}
