import { allGuideViews } from "@/lib/content";
import { renderLlmsTxt } from "@/lib/markdown";

// `/llms.txt`: what Helpino is, and every published guide step file.
export const dynamic = "force-static";

export function GET() {
  return new Response(renderLlmsTxt(allGuideViews()), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
