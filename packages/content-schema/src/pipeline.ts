// The content pipeline (M1): schemas, validator, bundle and shot list.
// Build-time only: it reads the file system and never runs in the browser.
export { checkContent, MAX_MEDIA_BYTES, type CheckResult, type Summary } from "./check.ts";
export { buildCountryBundle, stableJson, writeBundles, BUILD_DIR } from "./bundle.ts";
export {
  renderShotList,
  writePlaceholders,
  writeShotLists,
  placeholderSvg,
  SHOT_LIST,
} from "./shotlist.ts";
export {
  classifyTranslation,
  flattenStrings,
  hashStrings,
  sourceHash,
  type TranslationState,
} from "./strings.ts";
export type { Finding } from "./findings.ts";
export type * from "./types.ts";
