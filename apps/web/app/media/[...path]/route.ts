import { readFileSync } from "node:fs";
import { mediaFiles, mediaPath } from "@/lib/content";

// The guides' screenshots, read from `content/` at build time.
export const dynamicParams = false;

const TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

export function generateStaticParams() {
  return [...mediaFiles()].map((file) => ({ path: file.split("/") }));
}

export async function GET(_request: Request, { params }: RouteContext<"/media/[...path]">) {
  const file = (await params).path.join("/");
  // Only files the guides name: never an arbitrary path under content/.
  if (!mediaFiles().has(file)) return new Response("Not found\n", { status: 404 });
  const type = TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream";
  return new Response(readFileSync(mediaPath(file)), { headers: { "Content-Type": type } });
}
