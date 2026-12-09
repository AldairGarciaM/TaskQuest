import { afterEach, describe, expect, it } from "vitest";

import { NotificationHub } from "@/lib/notifications/listener";
import { prisma } from "@/lib/prisma";

import { createUser } from "./helpers";

const hubs: NotificationHub[] = [];
afterEach(async () => {
  await Promise.all(hubs.splice(0).map((hub) => hub.close()));
});

function newHub(url = process.env.DATABASE_URL) {
  const hub = new NotificationHub(url);
  hubs.push(hub);
  return hub;
}

/** Resolves once `predicate` holds, or fails after a few seconds. */
async function waitFor(predicate: () => boolean, state: () => unknown, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out; state: ${JSON.stringify(state())}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("NotificationHub", () => {
  it("wakes up only the subscribers of the user whose notifications changed", async () => {
    const [me, other] = await Promise.all([createUser(), createUser()]);
    const organization = await prisma.organization.create({ data: { name: "Equipo", slug: `equipo-${Date.now()}` } });
    const hub = newHub();
    const calls = { me: 0, other: 0 };
    hub.subscribe(me.id, () => calls.me++);
    hub.subscribe(other.id, () => calls.other++);

    await waitFor(() => hub.listening, () => calls);
    // Connecting wakes everyone once, to catch up.
    await waitFor(() => calls.me === 1 && calls.other === 1, () => calls);

    const notice = await prisma.notification.create({
      data: { type: "ORG_TASK_ASSIGNED", userId: me.id, organizationId: organization.id, taskTitle: "Portada" },
    });
    await waitFor(() => calls.me === 2, () => calls);

    await prisma.notification.update({ where: { id: notice.id }, data: { readAt: new Date() } });
    await waitFor(() => calls.me === 3, () => calls);

    await prisma.notification.delete({ where: { id: notice.id } });
    await waitFor(() => calls.me === 4, () => calls);
    expect(calls.other).toBe(1);
  });

  it("stops waking a subscriber once it unsubscribes", async () => {
    const me = await createUser();
    const organization = await prisma.organization.create({ data: { name: "Equipo", slug: `equipo-${Date.now()}` } });
    const hub = newHub();
    let calls = 0;
    const unsubscribe = hub.subscribe(me.id, () => calls++);
    await waitFor(() => hub.listening && calls === 1, () => ({ listening: hub.listening, calls }));

    unsubscribe();
    await prisma.notification.create({
      data: { type: "ORG_TASK_ASSIGNED", userId: me.id, organizationId: organization.id, taskTitle: "Portada" },
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(calls).toBe(1);
  });

  it("reports it isn't listening when it can't connect, without throwing", async () => {
    const url = new URL(process.env.DATABASE_URL!);
    url.port = "1";
    const hub = newHub(url.toString());
    hub.subscribe("someone", () => {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(hub.listening).toBe(false);
  });
});
