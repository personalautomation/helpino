import { countryBundles } from "@/lib/content";
import { guideLanguages, guideView, taskSlug } from "@/lib/guide";
import { renderLlmsTxt } from "@/lib/markdown";

// `/llms.txt`: what Helpino is, and every published guide step file.
export const dynamic = "force-static";

export function GET() {
  const guides = countryBundles().flatMap((bundle) =>
    Object.keys(bundle.tasks).flatMap((id) =>
      guideLanguages(bundle, taskSlug(id)).flatMap(
        (lang) => guideView(bundle, taskSlug(id), lang) ?? [],
      ),
    ),
  );
  return new Response(renderLlmsTxt(guides), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
