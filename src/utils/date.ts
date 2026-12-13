const furthestAheadUtcOffsetMs = 14 * 60 * 60 * 1000;

/** Today's date in the time zone furthest ahead of UTC, so that nobody's own "today" counts as the future. */
export function latestCalendarDate(now = new Date()) {
  return new Date(now.getTime() + furthestAheadUtcOffsetMs).toISOString().slice(0, 10);
}
