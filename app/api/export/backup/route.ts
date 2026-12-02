import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const dump = {
    app: "vinted-command-centre",
    version: 1,
    exportedAt: new Date().toISOString(),
    items: db.prepare("SELECT * FROM items").all(),
    photos: db.prepare("SELECT * FROM photos").all(),
    price_history: db.prepare("SELECT * FROM price_history").all(),
    settings: db.prepare("SELECT * FROM settings").all(),
    activity: db.prepare("SELECT * FROM activity ORDER BY id DESC LIMIT 5000").all(),
  };
  return new NextResponse(JSON.stringify(dump, null, 1), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="vcc-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
