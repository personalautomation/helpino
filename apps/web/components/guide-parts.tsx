import { getTranslations } from "next-intl/server";
import { Notice, PortalLabel } from "@helpino/ui";
import type { Locale } from "@/i18n/locales";
import {
  labelTranslation,
  splitAtLabel,
  stepPath,
  type GuideView,
  type StepView,
} from "@/lib/guide";

/**
 * A content text with `{ui_label}` shown as the portal's label next to its
 * translation; a step without a portal label drops the placeholder.
 */
export function LabelledText({ text, step }: { text: string; step: StepView }) {
  const parts = splitAtLabel(text);
  return parts.map((part, i) => (
    <span key={i}>
      {part}
      {i < parts.length - 1 && step.labelPt && (
        <PortalLabel pt={step.labelPt} translation={labelTranslation(step)} />
      )}
    </span>
  ));
}

/** The draft and "not translated yet" notices every guide page carries. */
export async function GuideNotices({ locale, guide }: { locale: Locale; guide: GuideView }) {
  const t = await getTranslations({ locale, namespace: "guide" });
  return (
    <>
      {guide.draft && <Notice tone="draft">{t("draftNotice")}</Notice>}
      {!guide.translated && <Notice tone="info">{t("notTranslated")}</Notice>}
    </>
  );
}

/** The guide's steps as links, the current one marked. */
export function StepList({
  locale,
  guide,
  current,
}: {
  locale: Locale;
  guide: GuideView;
  current?: string;
}) {
  return (
    <ol className="step-list" lang={guide.lang}>
      {guide.steps.map((step) => (
        <li key={step.id}>
          <a
            href={stepPath(locale, guide, step.id)}
            aria-current={step.id === current ? "step" : undefined}
          >
            <span className="step-number" aria-hidden="true">
              {step.number}
            </span>
            {step.title}
          </a>
        </li>
      ))}
    </ol>
  );
}
