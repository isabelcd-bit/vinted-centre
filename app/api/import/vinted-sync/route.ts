import { NextRequest, NextResponse } from "next/server";
import { applySync, checkSyncToken, lastSyncInfo, syncTokenConfigured, SyncPayload } from "@/lib/vinted-sync";
import { authEnabled, sessionValid } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Receiver for the Chrome extension. Auth rules:
//  - Writes (POST): if SYNC_TOKEN is set, the x-sync-token header must match.
//    Else if APP_PASSWORD is set, a valid session cookie is required.
//    Else open (localhost dev only — never expose the port publicly).
//  - Reads (GET, used by the Settings page): token, valid session, or open.
function authorizedWrite(req: NextRequest): boolean {
  if (syncTokenConfigured()) return checkSyncToken(req.headers.get("x-sync-token"));
  if (authEnabled()) return sessionValid();
  return true;
}

function authorizedRead(req: NextRequest): boolean {
  if (checkSyncToken(req.headers.get("x-sync-token"))) return true;
  if (authEnabled()) return sessionValid();
  return !syncTokenConfigured();
}

export async function POST(req: NextRequest) {
  if (!authorizedWrite(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = (await req.json()) as SyncPayload;
    if (!body || !Array.isArray(body.items)) {
      return NextResponse.json({ error: "Payload must contain items[]" }, { status: 400 });
    }
    const result = await applySync(body);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  if (!authorizedRead(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ syncTokenConfigured: syncTokenConfigured(), ...lastSyncInfo() });
}
