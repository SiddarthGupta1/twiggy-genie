import type { Metadata } from "next";
import { ConnectAssistant } from "@/components/connect-assistant";
import { ConnectedApps } from "@/components/connected-apps";
import { requirePageUser } from "@/lib/auth/current-user";
import { listTokens } from "@/lib/auth/tokens";
import { getDb } from "@/lib/db/client";

export const metadata: Metadata = { title: "Connect an assistant" };

/**
 * Vercel also gives every deployment an address of its own, behind a Vercel login that an
 * assistant can't pass. So the settings always use the public address, wherever the user is.
 */
function publicOrigin(): string | undefined {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host && `https://${host}`;
}

export default async function ConnectPage() {
  const { profile } = await requirePageUser();
  const apps = await listTokens(getDb(), profile.userId);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Order from your AI assistant</h1>
      <p className="text-muted mt-2 mb-5">
        Connect Claude Desktop, Cursor or any app that supports MCP. Your diet, allergies and budget
        apply there too, and a connected app can&apos;t change them.
      </p>
      <ConnectAssistant origin={publicOrigin()} />
      <ConnectedApps apps={apps} />
    </div>
  );
}
