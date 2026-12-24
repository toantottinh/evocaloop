/**
 * Pure (no-side-effect) logic for the "Daily NEW limit" feature.
 *
 * This module is intentionally free of any Supabase import so it can be unit
 * tested in isolation and reused by both the hook and the UI without mock setup.
 *
 * Rules implemented here (see the feature spec):
 *  - A NEW card counts against the daily quota exactly ONCE — the first time it
 *    is rated (i.e. introduced into learning). Again/F2/typing retries never
 *    consume additional quota (enforced via the idempotent introduced-set).
 *  - Already-introduced words are skipped so they keep their place in the SRS
 *    pipeline without burning NEW quota again.
 *  - Review / learning / relearning words are unlimited — only NEW is capped.
 */

// Business timezone helpers (Asia/Ho_Chi_Minh) — xem src/utils/time.js.
import { BUSINESS_TIMEZONE, getBusinessDateKey } from '../utils/time.js';
export { BUSINESS_TIMEZONE, getBusinessDateKey };

/** Default NEW cards a user may introduce per day when no setting exists. */
export const DEFAULT_DAILY_NEW_LIMIT = 10;

/** Maximum NEW cards a user may introduce per day. */
export const DAILY_NEW_LIMIT_MAX = 100;

/** Setting key under which the daily limit is persisted in `user_settings`. */
export const DAILY_NEW_LIMIT_KEY = 'daily_new_limit';

/**
 * Resolve a daily-new-limit setting to a supported integer.
 * - Falls back to `fallback` when absent/invalid (NaN, null, …).
 * - Clamps into [0, DAILY_NEW_LIMIT_MAX].
 * @param {*} value
 * @param {number} fallback default when value is absent/invalid
 * @returns {number} a valid limit within [0, DAILY_NEW_LIMIT_MAX]
 */
function resolveLimit(value, fallback) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.round(n), 0), DAILY_NEW_LIMIT_MAX);
}

/**
 * Resolve an arbitrary setting value into a valid daily-new-limit integer.
 * - Falls back to DEFAULT_DAILY_NEW_LIMIT when absent/invalid (NaN, null, …).
 * - Clamps into [0, DAILY_NEW_LIMIT_MAX].
 * @param {*} value
 * @returns {number} a valid limit within [0, DAILY_NEW_LIMIT_MAX]
 */
export function resolveDailyNewLimit(value) {
  return resolveLimit(value, DEFAULT_DAILY_NEW_LIMIT);
}

/**
 * Stable Vietnam business date key ("YYYY-MM-DD") used to bucket daily
 * NEW-introductions (`daily_new_progress.day`) and any other daily progress.
 *
 * EngFore targets Vietnamese learners, so the business day is
 * Asia/Ho_Chi_Minh (UTC+7). The old implementation derived the key from UTC,
 * which meant every day between 00:00 and 06:59 Vietnam time the app still
 * bucketed new words into YESTERDAY's record — the daily quota/goal looked
 * already completed before the user had studied anything that day.
 *
 * @param {Date|{}|string|number} [date=new Date()]
 * @returns {string} "YYYY-MM-DD" (Asia/Ho_Chi_Minh)
 */
export const getDailyDateKey = getBusinessDateKey;

/**
 * Select the NEW words that may be introduced to a session today.
 *
 * A word is selected (and thus eligible to consume quota) only if it has not
 * already been introduced today. The selection is then capped by the
 * remaining quota: `dailyNewLimit - introducedToday`.
 *
 * @param {Array} newWords           NEW words fetched for the session (one set)
 * @param {number} dailyNewLimit      quota for the day (already resolved)
 * @param {Array<string|number>} introducedTodayIds  word_sense_ids introduced today
 * @returns {Array} NEW words allowed into the session today (<= remaining quota)
 */
export function selectNewWordsForToday(newWords, dailyNewLimit, introducedTodayIds = []) {
  const limit = resolveDailyNewLimit(dailyNewLimit);
  const introduced = new Set(
    (introducedTodayIds || []).map((id) => (id == null ? '' : String(id)))
  );
  const available = (newWords || []).filter((w) => {
    let wid = '';
    if (w) wid = String(w.id ?? w.word_sense_id ?? '');
    return !introduced.has(wid);
  });
  const remaining = Math.max(0, limit - introduced.size);
  return available.slice(0, Math.max(0, remaining));
}

/** Key under which weekly NEW settings are persisted in `user_settings`. */
export const WEEKLY_NEW_SETTINGS_KEY = 'weekly_new_settings';

/** Key under which the last set the user studied is persisted (for weekly "next sets" mode). */
export const WEEKLY_LAST_SET_KEY = 'weekly_last_set_id';

/** Key under which the daily by-set selection is persisted. */
export const WEEKLY_BY_SET_DAY_KEY = 'weekly_by_set_day';

/** Maximum quantity for weekly NEW settings. */
export const WEEKLY_NEW_MAX = 100;

/** Weekday labels: 1 = Thứ 2 (Mon), ..., 7 = Chủ Nhật (Sun). */
export const WEEKDAY_LABELS = {
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
  7: 'Chủ Nhật',
};

/**
 * Resolve weekly NEW settings from a raw `user_settings.value_jsonb`.
 * Falls back to safe defaults (disabled) when absent/invalid.
 * @param {*} value - raw value from user_settings.value_jsonb
 * @returns {{ enabled: boolean, weekday: number|null, mode: 'by_set'|'by_word'|null, quantity: number|null }}
 */
export function resolveWeeklyNewSettings(value) {
  const defaults = { enabled: false, weekday: null, mode: null, quantity: null };
  if (value == null) return defaults;
  const raw = typeof value === 'object' && value !== null ? value : {};
  const enabled = Boolean(raw.enabled);
  const weekday = raw.weekday != null ? Number(raw.weekday) : null;
  const mode = raw.mode === 'by_set' || raw.mode === 'by_word' ? raw.mode : null;
  const quantity = raw.quantity != null ? Number(raw.quantity) : null;
  return {
    enabled,
    weekday: Number.isFinite(weekday) && weekday >= 1 && weekday <= 7 ? Math.round(weekday) : null,
    mode,
    quantity: Number.isFinite(quantity) && quantity >= 0 ? Math.min(Math.round(quantity), WEEKLY_NEW_MAX) : null,
  };
}

/** Get the Vietnamese label for a weekday number (1-7). @returns {string} */
export function getWeekdayLabel(weekday) {
  return WEEKDAY_LABELS[weekday] || '';
}

/**
 * Check if today (Vietnam business date) matches the selected weekday.
 * Weekday: 1 = Thứ 2 (Mon), ..., 7 = Chủ Nhật (Sun).
 * @param {number} weekday - 1-7
 * @returns {boolean}
 */
export function isWeekdayToday(weekday) {
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return false;
  const weekdayName = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: BUSINESS_TIMEZONE,
  }).format(new Date());
  const weekdayNumbers = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return weekdayNumbers[weekdayName] === weekday;
}

/**
 * Select up to `count` set IDs after the last studied set, wrapping to the
 * beginning when the end of the prioritized list is reached.
 * @param {Array<string|number>} prioritizedSetIds
 * @param {string|number|null} lastSetId
 * @param {number} [count=1]
 * @returns {Array<string|number>}
 */
export function selectNextSetIds(prioritizedSetIds, lastSetId, count = 1) {
  const setIds = prioritizedSetIds || [];
  if (setIds.length === 0 || !Number.isInteger(count) || count <= 0) return [];

  const lastIndex = lastSetId == null
    ? -1
    : setIds.findIndex((id) => String(id) === String(lastSetId));
  const startIndex = lastIndex < 0 ? 0 : (lastIndex + 1) % setIds.length;
  return Array.from(
    { length: Math.min(count, setIds.length) },
    (_, index) => setIds[(startIndex + index) % setIds.length],
  );
}

/**
 * Keep weekly NEW words in the session while preserving the due/learning order.
 * When the session is full, the lowest-priority existing words remain queued
 * for a later session.
 * @param {Array} existingWords
 * @param {Array} weeklyNewWords
 * @param {number} sessionSize
 * @returns {Array}
 */
export function mergeWeeklyNewWords(existingWords, weeklyNewWords, sessionSize) {
  const maxSize = Math.max(0, Math.floor(Number(sessionSize) || 0));
  const newWords = (weeklyNewWords || []).slice(0, maxSize);
  const existingSlots = maxSize - newWords.length;
  return [...(existingWords || []).slice(0, existingSlots), ...newWords];
}
