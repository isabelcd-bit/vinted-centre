import sharp from "sharp";
import fs from "fs";
import path from "path";
import { getDb, uid, nowIso, uploadDir } from "./db";
import { Photo } from "./types";

export const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/avif"]);

export function photoPath(p: Photo, edited = false): string {
  const suffix = edited || p.is_edited ? ".edit.webp" : ".jpg";
  return path.join(uploadDir, `${p.id}${suffix}`);
}

export function originalPath(p: Photo): string {
  return path.join(uploadDir, `${p.id}.jpg`);
}

export async function storeUpload(buf: Buffer, originalName: string, itemId: string | null = null): Promise<Photo> {
  const id = uid();
  const norm = path.join(uploadDir, `${id}.jpg`);
  const meta = await sharp(buf, { failOn: "none" })
    .rotate() // respect EXIF orientation
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(norm);
  const row = {
    id,
    item_id: itemId,
    filename: `${id}.jpg`,
    original_filename: originalName || "photo.jpg",
    is_edited: 0,
    edits: null,
    position: 0,
    is_cover: 0,
    width: meta.width,
    height: meta.height,
    created_at: nowIso(),
  };
  getDb().prepare(`INSERT INTO photos (id, item_id, filename, original_filename, is_edited, edits, position, is_cover, width, height, created_at)
    VALUES (@id, @item_id, @filename, @original_filename, @is_edited, @edits, @position, @is_cover, @width, @height, @created_at)`).run(row);
  return getDb().prepare("SELECT * FROM photos WHERE id=?").get(id) as Photo;
}

export interface EditOps {
  rotate?: number; // degrees, applied on top of previous
  crop?: { x: number; y: number; width: number; height: number };
  brightness?: number; // -1..1 multiplier-ish
  contrast?: number; // -1..1
  sharpen?: boolean; // clarity
  resize?: { width?: number; height?: number; fit?: "cover" | "inside" };
  grayscale?: boolean;
}

export async function applyEdits(photo: Photo, ops: EditOps): Promise<Photo> {
  const src = photo.is_edited ? photoPath(photo, true) : originalPath(photo);
  let img = sharp(src);
  if (ops.rotate) img = img.rotate(ops.rotate);
  if (ops.crop) img = img.extract({
    left: Math.max(0, Math.round(ops.crop.x)),
    top: Math.max(0, Math.round(ops.crop.y)),
    width: Math.max(1, Math.round(ops.crop.width)),
    height: Math.max(1, Math.round(ops.crop.height)),
  });
  if (ops.brightness != null) img = img.modulate({ brightness: 1 + Math.max(-0.9, Math.min(0.9, ops.brightness)) });
  if (ops.contrast != null) img = img.linear(1 + Math.max(-0.8, Math.min(0.8, ops.contrast)), -(128 * Math.max(-0.8, Math.min(0.8, ops.contrast))));
  if (ops.sharpen) img = img.sharpen({ sigma: 1.2 });
  if (ops.grayscale) img = img.grayscale();
  if (ops.resize?.width || ops.resize?.height) {
    img = img.resize({
      width: ops.resize.width || undefined,
      height: ops.resize.height || undefined,
      fit: ops.resize.fit === "cover" ? "cover" : "inside",
      withoutEnlargement: true,
    });
  }
  const out = photoPath(photo, true);
  const meta = await img.webp({ quality: 90 }).toFile(out);
  const prevEdits = photo.edits ? JSON.parse(photo.edits) : [];
  const newEdits = [...prevEdits, ops];
  getDb().prepare("UPDATE photos SET is_edited=1, edits=?, width=?, height=? WHERE id=?")
    .run(JSON.stringify(newEdits), meta.width, meta.height, photo.id);
  return getDb().prepare("SELECT * FROM photos WHERE id=?").get(photo.id) as Photo;
}

export type CoverStyle = "white" | "lifestyle" | "original" | "sand" | "ink";

// Creates a consistent cover: the (edited) photo placed on a clean solid
// background card. Never alters the product itself.
export async function makeCover(photo: Photo, style: CoverStyle): Promise<Photo> {
  const src = photo.is_edited ? photoPath(photo, true) : originalPath(photo);
  const bg: Record<CoverStyle, { r: number; g: number; b: number }> = {
    white: { r: 255, g: 255, b: 255 },
    lifestyle: { r: 250, g: 247, b: 242 }, // warm cream, photo kept as-is
    sand: { r: 241, g: 235, b: 226 },
    ink: { r: 38, g: 34, b: 28 },
    original: { r: 255, g: 255, b: 255 },
  };
  if (style === "original" || style === "lifestyle") {
    getDb().prepare("UPDATE photos SET is_cover=1 WHERE id=?").run(photo.id);
    return getDb().prepare("SELECT * FROM photos WHERE id=?").get(photo.id) as Photo;
  }
  const canvas = 1200;
  const img = sharp(src);
  const meta = await img.metadata();
  const w = meta.width || 1, h = meta.height || 1;
  const scale = Math.min((canvas * 0.82) / w, (canvas * 0.82) / h, 1);
  const rw = Math.round(w * scale), rh = Math.round(h * scale);
  const resized = await img.resize({ width: rw, height: rh, fit: "fill" }).webp({ quality: 92 }).toBuffer();
  const out = photoPath(photo, true);
  await sharp({ create: { width: canvas, height: canvas, channels: 3, background: bg[style] } })
    .composite([{ input: resized, left: Math.round((canvas - rw) / 2), top: Math.round((canvas - rh) / 2) }])
    .webp({ quality: 92 })
    .toFile(out);
  const prevEdits = photo.edits ? JSON.parse(photo.edits) : [];
  getDb().prepare("UPDATE photos SET is_edited=1, is_cover=1, edits=?, width=?, height=? WHERE id=?")
    .run(JSON.stringify([...prevEdits, { cover: style }]), canvas, canvas, photo.id);
  return getDb().prepare("SELECT * FROM photos WHERE id=?").get(photo.id) as Photo;
}

export async function deletePhotoFile(p: Photo) {
  for (const f of [originalPath(p), photoPath(p, true)]) {
    try { fs.unlinkSync(f); } catch { /* already gone */ }
  }
}

export async function dominantColors(p: Photo, count = 3): Promise<string[]> {
  const src = p.is_edited ? photoPath(p, true) : originalPath(p);
  const { dominant } = await sharp(src).stats();
  const hex = (v: number) => v.toString(16).padStart(2, "0");
  const toHex = (ch: { r: number; g: number; b: number }) => `#${hex(ch.r)}${hex(ch.g)}${hex(ch.b)}`;
  const out = [toHex(dominant)];
  return out;
}

export function colourNameFromHex(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx - mn < 24) return l > 200 ? "white" : l > 140 ? "light grey" : l > 60 ? "grey" : "black";
  const d = mx - mn;
  let h = 0;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  if (h < 20 || h >= 340) return "red";
  if (h < 45) return "orange";
  if (h < 70) return "yellow";
  if (h < 160) return "green";
  if (h < 200) return "teal";
  if (h < 255) return "blue";
  if (h < 300) return "purple";
  return "pink";
}
