import { NextRequest, NextResponse } from "next/server";
import { saveStyleFeedback, styleProfile } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ style: styleProfile() });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  return NextResponse.json({ style: saveStyleFeedback({ note: body.note, example: body.example }) });
}
