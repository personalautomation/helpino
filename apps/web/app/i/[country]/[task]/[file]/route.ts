import { allGuideViews, countryBundle } from "@/lib/content";
import { guideView } from "@/lib/guide";
import { renderStepMarkdown } from "@/lib/markdown";

// `/i/<country>/<task>/<step>.<lang>.md`: a guide step as public markdown.
export const dynamicParams = false;

export function generateStaticParams() {
  return allGuideViews().flatMap((guide) =>
    guide.steps.map((step) => ({
      country: guide.country,
      task: guide.slug,
      file: `${step.id}.${guide.lang}.md`,
    })),
  );
}

export async function GET(
  _request: Request,
  { params }: RouteContext<"/i/[country]/[task]/[file]">,
) {
  const { country, task, file } = await params;
  const [, step, lang] = /^(.+)\.([\w-]+)\.md$/.exec(file) ?? [];
  const bundle = countryBundle(country);
  const guide = bundle && lang ? guideView(bundle, task, lang) : undefined;
  const markdown =
    guide && guide.lang === lang && step ? renderStepMarkdown(guide, step) : undefined;
  if (!markdown) return new Response("Not found\n", { status: 404 });
  return new Response(markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
