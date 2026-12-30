// Counts visits, chapters started and finished, restored progress and failed checks, each with an invisible
// image from GoatCounter. No script of theirs runs here, there are no cookies, and GoatCounter never receives
// a learner's code. A course switches it on with `counter: { code, host, path }`:
// `code` is the site code chosen at goatcounter.com, `path` is the name its visits get there, and only the
// course published on `host` is counted, not local copies, tests or other people's versions.

export const counterUrl = (counter) => (counter?.code ? `https://${counter.code}.goatcounter.com/count` : null);

export const isCounted = (hostname, counter) => Boolean(counter?.code) && hostname === counter.host;

/** The image that counts one visit or, given an event such as `chapter-finished/ownership`, one of those. */
export function imageUrl(event, unique, counter) {
  return `${counterUrl(counter)}?${new URLSearchParams({ p: event ?? counter.path, ...(event && { e: 'true' }), rnd: unique })}`;
}
