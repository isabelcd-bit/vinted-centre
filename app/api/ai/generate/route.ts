import { NextRequest, NextResponse } from "next/server";
import { getItem, itemToPlain, updateItem } from "@/lib/items";
import { getSetting } from "@/lib/db";
import { generateListing, saveListingBundle, aiConfigured } from "@/lib/ai";
import { marketReference } from "@/lib/stats";
import { parseJson, ListingBundle, AiDetected } from "@/lib/types";

export const dynamic = "force-dynamic";

// body: { itemId?, fields?, detected?, language?, tone?, length?, apply?: boolean }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const language: string = body.language || "pt-PT";
    const tone: string = body.tone || "friendly";
    const length = body.length === "short" || body.length === "long" ? body.length : "medium";
    let item = body.itemId ? getItem(body.itemId) : undefined;
    const fields = { ...(item ? itemToPlain(item) : {}), ...(body.fields || {}) };
    const detected: AiDetected = body.detected || parseJson(item?.ai_detected ?? null, {});
    const categories: string[] = getSetting("categories", []);
    const refs = marketReference(fields.category || detected.category?.value || "", fields.brand || detected.brand?.value || "");

    const result = await generateListing({
      item: fields,
      detected,
      language, tone, length,
      categories: categories.length ? categories : ["Other"],
      marketReference: refs,
    });

    const bundle: ListingBundle = { [language]: result.content };
    if (item) {
      saveListingBundle(item, bundle);
      if (result.content.category_suggestion && !fields.category) {
        updateItem(item.id, { category: result.content.category_suggestion });
      }
      if (body.apply && result.content.price_suggestion != null) {
        const patch: Record<string, unknown> = {};
        if (!fields.listing_price) patch.listing_price = result.content.price_suggestion;
        if (!fields.current_price) { patch.current_price = result.content.price_suggestion; patch.price_source = "ai"; }
        if (result.content.price_min_suggestion != null && !fields.min_price) patch.min_price = result.content.price_min_suggestion;
        updateItem(item.id, patch as never);
      }
      item = getItem(item.id)!;
    }
    return NextResponse.json({
      ...result,
      aiConfigured: aiConfigured(),
      marketReference: refs,
      item: item ? itemToPlain(item) : undefined,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
