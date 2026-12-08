"use client";

import { useEffect } from "react";

import { CALENDAR_VIEW_COOKIE, type CalendarViewMode } from "@/lib/calendar";

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Remembers the view on screen for the next visit. Written by the browser, not by the request,
 * so prefetching a link to the other view doesn't change it.
 */
export default function RememberView({ view }: { view: CalendarViewMode }) {
  useEffect(() => {
    document.cookie = `${CALENDAR_VIEW_COOKIE}=${view}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
  }, [view]);
  return null;
}
