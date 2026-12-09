// The rules engine (decision A14): JsonLogic with Helpino's operations, a
// static checker for content, and the replay of the event ledger. Pure
// TypeScript with no dependencies: it runs the same in the browser, on the
// server and in tests, and never reads the clock or storage.
export { checkLogic, type CheckScope, type Problem, type Root } from "./check.ts";
export {
  evaluate,
  LogicError,
  OPERATIONS,
  type Env,
  type Ledgers,
  type PeriodInfo,
} from "./logic.ts";
export {
  ledgerUpdates,
  periodsOf,
  replay,
  type ActiveAlert,
  type Notice,
  type NoticeCode,
  type ReplayInput,
  type ReplayResult,
  type TaskInstance,
} from "./replay.ts";
export type * from "./types.ts";
