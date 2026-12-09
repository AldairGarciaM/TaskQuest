import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { notificationHub } from "@/lib/notifications/listener";
import { getNotificationFeed, getNotificationSignature } from "@/lib/notifications/server";
import { isSessionCurrent } from "@/lib/session-version";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** How often the server looks for changes when it can't LISTEN (the listening connection is down). */
const POLL_MS = 2_500;
/** While LISTEN works, a check now and then anyway, in case a wake-up was lost. */
const SAFETY_CHECK_MS = 60_000;
/** A comment line now and then keeps proxies from closing an idle connection. */
const HEARTBEAT_MS = 20_000;
/**
 * The stream ends on its own after a few minutes and the browser reconnects (EventSource does it
 * by itself), so it fits serverless time limits and re-checks the session on every reconnect.
 */
const LIFETIME_MS = 4 * 60_000;
const RETRY_MS = 3_000;

/**
 * Server-Sent Events for the navbar bell: sends the notification feed (`event: feed`) right away
 * and again whenever it changes. A database trigger NOTIFYs each change and the process-wide
 * listener wakes this stream up, so it only queries when something happened; if LISTEN isn't
 * available it polls every few seconds instead.
 * Under /api the proxy doesn't run, so the session is checked here.
 */
export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId || !(await isSessionCurrent(userId, session.user.sessionVersion))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();
  let closed = false;
  let nextCheck: ReturnType<typeof setTimeout> | undefined;
  let lifetime: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let unsubscribe = () => {};
  const stop = () => {
    unsubscribe();
    clearTimeout(nextCheck);
    clearTimeout(lifetime);
    clearInterval(heartbeat);
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        stop();
        controller.close();
      };
      request.signal.addEventListener("abort", close);
      if (request.signal.aborted) return close();

      let signature = "";
      let checking = false;
      let again = false;
      const check = async () => {
        if (closed) return;
        // Wake-ups that arrive mid-check are folded into one more check right after.
        if (checking) {
          again = true;
          return;
        }
        checking = true;
        clearTimeout(nextCheck);
        try {
          const next = await getNotificationSignature(userId);
          if (next !== signature) {
            signature = next;
            send(`event: feed\ndata: ${JSON.stringify(await getNotificationFeed(userId))}\n\n`);
          }
        } catch (error) {
          // A database hiccup: end the stream; the browser reconnects and starts fresh.
          console.error("notification stream check failed", error);
          checking = false;
          close();
          return;
        }
        checking = false;
        if (closed) return;
        if (again) {
          again = false;
          void check();
          return;
        }
        nextCheck = setTimeout(check, notificationHub.listening ? SAFETY_CHECK_MS : POLL_MS);
      };

      send(`retry: ${RETRY_MS}\n\n`);
      unsubscribe = notificationHub.subscribe(userId, () => void check());
      await check();
      heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      lifetime = setTimeout(close, LIFETIME_MS);
    },
    cancel() {
      closed = true;
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Tell nginx-style proxies not to buffer the stream.
      "X-Accel-Buffering": "no",
    },
  });
}
