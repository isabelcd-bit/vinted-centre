import { NextResponse } from "next/server";
import { dashboardStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(dashboardStats());
}
