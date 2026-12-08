import { ImageResponse } from "next/og";

// App icons drawn at build time: a white "H" on the brand blue. The maskable one
// keeps the letter inside the safe zone (the middle 80%) Android crops to.
export const dynamicParams = false;

const ICONS: Record<string, { size: number; maskable?: boolean }> = {
  "icon-192.png": { size: 192 },
  "icon-512.png": { size: 512 },
  "maskable-512.png": { size: 512, maskable: true },
  "apple-touch-icon.png": { size: 180, maskable: true },
};

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_request: Request, { params }: RouteContext<"/icons/[name]">) {
  const icon = ICONS[(await params).name];
  if (!icon) return new Response("Not found\n", { status: 404 });
  const { size, maskable } = icon;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#1d5fa8",
        color: "#ffffff",
        borderRadius: maskable ? 0 : size * 0.22,
        fontSize: size * (maskable ? 0.5 : 0.66),
        fontWeight: 700,
        fontFamily: "sans-serif",
      }}
    >
      H
    </div>,
    { width: size, height: size },
  );
}
