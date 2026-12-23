import { createEvalUser } from "@/lib/auth/eval-user";
import { profileInput } from "@/lib/auth/profile";
import { getDb } from "@/lib/db/client";
import { readBody, respond } from "@/lib/http/api";

/** Required contract: profile in, {"token": "..."} out. The token is an MCP bearer token. */
export function POST(request: Request) {
  return respond(async () => {
    const profile = await readBody(request, profileInput);
    return Response.json({ token: await createEvalUser(getDb(), profile) });
  });
}
