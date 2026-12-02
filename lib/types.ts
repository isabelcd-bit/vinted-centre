export const DEFAULT_STATUSES = [
  "to_photograph",
  "photographed",
  "draft",
  "listed",
  "reserved",
  "sold",
  "awaiting_shipment",
  "shipped",
  "completed",
  "archived",
] as const;

export type Status = (typeof DEFAULT_STATUSES)[number] | string;

export const DEFAULT_CATEGORIES = [
  "Tops", "T-shirts", "Sweaters & Knitwear", "Shirts & Blouses",
  "Dresses", "Skirts", "Trousers", "Jeans", "Shorts", "Jackets & Coats",
  "Blazers", "Activewear", "Swimwear", "Lingerie & Sleepwear",
  "Shoes", "Bags & Purses", "Accessories", "Jewellery", "Hats & Scarves",
  "Other",
];

export const CONDITIONS = [
  "New with tags", "New without tags", "Very good", "Good", "Satisfactory",
];

export interface Item {
  id: string;
  vinted_id: string | null;
  name: string;
  description: string;
  keywords: string;
  hashtags: string;
  category: string;
  brand: string;
  size: string;
  colour: string;
  material: string;
  style: string;
  condition: string;
  flaws: string;
  purchase_price: number | null;
  purchase_date: string | null;
  listing_price: number | null;
  current_price: number | null;
  min_price: number | null;
  date_listed: string | null;
  date_sold: string | null;
  sale_price: number | null;
  fees: number | null;
  packaging_cost: number | null;
  other_costs: number | null;
  net_profit: number | null;
  listing_url: string | null;
  order_ref: string | null;
  shipping_status: string;
  notes: string;
  platform: string;
  status: Status;
  ai_detected: string | null; // JSON: { field: { value, confidence, source: 'ai'|'user', confirmed } }
  listing_json: string | null; // JSON: { pt: {title, description, keywords, hashtags}, en: {...} }
  cover_photo_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Photo {
  id: string;
  item_id: string | null; // null = unattached (batch upload staging)
  filename: string;
  original_filename: string;
  is_edited: number;
  edits: string | null;
  position: number;
  is_cover: number;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface PriceHistoryEntry {
  id: number;
  item_id: string;
  price: number;
  date: string;
  source: string;
}

export interface AiField {
  value: string;
  confidence: number; // 0..1
  confirmed: boolean;
}

export type AiDetected = Record<string, AiField>;

export interface ListingContent {
  title: string;
  description: string;
  keywords: string;
  hashtags: string;
  category_suggestion?: string;
  price_suggestion?: number | null;
  price_min_suggestion?: number | null;
  price_basis?: string; // 'market_data' | 'estimate' | 'fallback'
  tone?: string;
  language?: string;
}

export type ListingBundle = Record<string, ListingContent>; // keyed by language

export function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}
