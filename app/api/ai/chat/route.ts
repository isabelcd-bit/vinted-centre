import { NextRequest, NextResponse } from "next/server";
import { assistantChat, aiConfigured, ChatTurn } from "@/lib/ai";
import { buildAssistantContext } from "@/lib/stats";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message: string = String(body.message || "");
    if (!message.trim()) return NextResponse.json({ error: "Empty message" }, { status: 400 });
    const history: ChatTurn[] = Array.isArray(body.history) ? body.history.slice(-12) : [];
    const context = buildAssistantContext();
    const result = await assistantChat(message, history, context);
    return NextResponse.json({ ...result, aiConfigured: aiConfigured() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
