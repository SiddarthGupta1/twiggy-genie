import { createEvalUser } from "@/lib/auth/eval-user";
import { profileInput } from "@/lib/auth/profile";
import { getDb } from "@/lib/db/client";

/** Required contract: profile in, {"token": "..."} out. The token is an MCP bearer token. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = profileInput.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({
      field: i.path.join(".") || "body",
      message: i.message,
    }));
    return Response.json({ error: "Invalid profile", issues }, { status: 400 });
  }
  const token = await createEvalUser(getDb(), parsed.data);
  return Response.json({ token });
}
