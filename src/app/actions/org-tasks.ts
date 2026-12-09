"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { dueDateFromInput } from "@/lib/dates";
import { addUserXp, unlockAchievements } from "@/lib/gamification/server";
import { notifyReview } from "@/lib/notifications/server";
import { canManageTasks } from "@/lib/organizations/permissions";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import type { Prisma } from "@/generated/prisma/client";
import {
  dueDateSchema,
  orgTaskInputSchema,
  reviewNoteSchema,
  taskIdSchema,
  type OrgTaskFieldErrors,
} from "@/lib/validations/task";
import { XP_BY_DIFFICULTY } from "@/lib/xp";

type Failure = {
  ok: false;
  error?: string;
  fieldErrors?: OrgTaskFieldErrors;
  /** The member must pick who reviews the task (taken from the pool, or its assigner can't review anymore). */
  needsReviewer?: true;
};
type Result<T = object> = ({ ok: true } & T) | Failure;

const NOT_FOUND: Failure = { ok: false, error: "No encontramos esa tarea." };
const FORBIDDEN: Failure = { ok: false, error: "No tienes permiso para hacer eso." };
const GENERIC_ERROR: Failure = { ok: false, error: "Algo salió mal. Intenta de nuevo." };
const NOT_A_MEMBER: OrgTaskFieldErrors = { assigneeId: ["Esa persona no es miembro de la organización"] };

/** The board, my missions (which list my team tasks and the open ones), the dashboard and my calendar. */
function revalidateBoard() {
  revalidatePath("/organizaciones", "layout");
  revalidatePath("/misiones");
  revalidatePath("/");
  revalidatePath("/calendario");
}

async function roleIn(organizationId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    select: { role: true },
  });
  return membership?.role ?? null;
}

/** The task plus the caller's role in its organization; null if it doesn't exist or they aren't a member. */
async function taskForMember(taskId: unknown, userId: string) {
  const id = taskIdSchema.safeParse(taskId);
  if (!id.success) return null;
  const task = await prisma.orgTask.findUnique({
    where: { id: id.data },
    select: {
      id: true,
      title: true,
      organizationId: true,
      status: true,
      assigneeId: true,
      selfAssigned: true,
      assignedById: true,
      difficulty: true,
    },
  });
  if (!task) return null;
  const role = await roleIn(task.organizationId, userId);
  return role ? { task, role } : null;
}

/** The user, if they're an owner or admin of the organization: the people who review tasks. */
async function reviewerIn(organizationId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    select: { role: true, user: { select: { id: true, firstName: true } } },
  });
  return membership && canManageTasks(membership.role) ? membership.user : null;
}

/** Tells someone a manager gave them a task (not when managers assign it to themselves). */
async function notifyAssigned(
  tx: Prisma.TransactionClient,
  assigneeId: string,
  manager: { id: string; firstName: string },
  organizationId: string,
  taskTitle: string,
) {
  if (assigneeId === manager.id) return;
  await notifyReview(tx, {
    type: "ORG_TASK_ASSIGNED",
    userId: assigneeId,
    organizationId,
    taskTitle,
    actorName: manager.firstName,
  });
}

function invalidInput(error: z.ZodError): Failure {
  return { ok: false, fieldErrors: z.flattenError(error).fieldErrors as OrgTaskFieldErrors };
}

export async function createOrgTask(organizationId: unknown, input: unknown): Promise<Result> {
  const user = await requireUser();
  const orgId = taskIdSchema.safeParse(organizationId);
  if (!orgId.success) return NOT_FOUND;
  const parsed = orgTaskInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const role = await roleIn(orgId.data, user.id);
  if (!role) return NOT_FOUND;
  if (!canManageTasks(role)) return FORBIDDEN;

  const { title, description, difficulty, dueDate, assigneeId } = parsed.data;
  if (assigneeId && !(await roleIn(orgId.data, assigneeId))) return { ok: false, fieldErrors: NOT_A_MEMBER };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.orgTask.create({
        data: {
          organizationId: orgId.data,
          title,
          description,
          difficulty,
          xpReward: XP_BY_DIFFICULTY[difficulty],
          dueDate: dueDate ? dueDateFromInput(dueDate) : null,
          assigneeId: assigneeId ?? null,
          assignedById: assigneeId ? user.id : null,
          createdById: user.id,
        },
      });
      if (assigneeId) await notifyAssigned(tx, assigneeId, user, orgId.data, title);
    });
  } catch (error) {
    console.error("createOrgTask failed", error);
    return GENERIC_ERROR;
  }

  revalidateBoard();
  return { ok: true };
}

/** Managers edit pending tasks, including who they're assigned to. */
export async function updateOrgTask(taskId: unknown, input: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (!canManageTasks(found.role)) return FORBIDDEN;
  if (found.task.status !== "PENDING") return { ok: false, error: notEditable(found.task.status) };

  const parsed = orgTaskInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { title, description, difficulty, dueDate, assigneeId } = parsed.data;
  if (assigneeId && !(await roleIn(found.task.organizationId, assigneeId))) {
    return { ok: false, fieldErrors: NOT_A_MEMBER };
  }

  const nextAssignee = assigneeId ?? null;
  const sameAssignee = nextAssignee === found.task.assigneeId;
  let updated: boolean;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const { count } = await tx.orgTask.updateMany({
        where: { id: found.task.id, status: "PENDING" },
        data: {
          title,
          description: description ?? null,
          difficulty,
          xpReward: XP_BY_DIFFICULTY[difficulty],
          dueDate: dueDate ? dueDateFromInput(dueDate) : null,
          assigneeId: nextAssignee,
          // Same person keeps how they got it; a new assignee was chosen by this manager.
          selfAssigned: nextAssignee !== null && sameAssignee && found.task.selfAssigned,
          ...(sameAssignee ? {} : { assignedById: nextAssignee ? user.id : null }),
        },
      });
      if (count === 0) return false;
      if (nextAssignee && !sameAssignee) await notifyAssigned(tx, nextAssignee, user, found.task.organizationId, title);
      return true;
    });
  } catch (error) {
    console.error("updateOrgTask failed", error);
    return GENERIC_ERROR;
  }
  if (!updated) return { ok: false, error: "Solo se pueden editar tareas pendientes." };

  revalidateBoard();
  return { ok: true };
}

/**
 * Managers move a pending task to another day (dragging it on the calendar), e.g. when something
 * urgent comes up. The assignee is told, unless they moved it themselves.
 */
export async function rescheduleOrgTask(taskId: unknown, dueDate: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (!canManageTasks(found.role)) return FORBIDDEN;
  const day = dueDateSchema.safeParse(dueDate);
  if (!day.success) return { ok: false, error: "Fecha no válida." };
  if (found.task.status !== "PENDING") return { ok: false, error: notEditable(found.task.status) };

  const newDueDate = dueDateFromInput(day.data);
  try {
    const moved = await prisma.$transaction(async (tx) => {
      const { count } = await tx.orgTask.updateMany({
        where: { id: found.task.id, status: "PENDING" },
        data: { dueDate: newDueDate },
      });
      if (count === 0) return false;
      if (found.task.assigneeId && found.task.assigneeId !== user.id) {
        await notifyReview(tx, {
          type: "ORG_TASK_RESCHEDULED",
          userId: found.task.assigneeId,
          organizationId: found.task.organizationId,
          taskTitle: found.task.title,
          actorName: user.firstName,
          dueDate: newDueDate,
        });
      }
      return true;
    });
    if (!moved) return { ok: false, error: "Solo se pueden mover tareas pendientes." };
  } catch (error) {
    console.error("rescheduleOrgTask failed", error);
    return GENERIC_ERROR;
  }

  revalidateBoard();
  return { ok: true };
}

function notEditable(status: string) {
  return status === "IN_REVIEW" ? "Revisa la tarea antes de editarla." : "Reabre la tarea antes de editarla.";
}

/** Deleting a completed task keeps the XP already paid. */
export async function deleteOrgTask(taskId: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (!canManageTasks(found.role)) return FORBIDDEN;

  await prisma.orgTask.deleteMany({ where: { id: found.task.id } });
  revalidateBoard();
  return { ok: true };
}

/** Any member takes an open task. Conditional update so two people can't take the same one. */
export async function claimOrgTask(taskId: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;

  const { count } = await prisma.orgTask.updateMany({
    where: { id: found.task.id, status: "PENDING", assigneeId: null },
    // A note left for a previous assignee isn't meant for the new one.
    data: { assigneeId: user.id, selfAssigned: true, assignedById: null, reviewNote: null },
  });
  if (count === 0) return { ok: false, error: "Alguien más ya tomó esta tarea." };

  revalidateBoard();
  return { ok: true };
}

/** Gives back a task you took yourself. Tasks a manager assigned to you stay yours. */
export async function releaseOrgTask(taskId: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;

  const { count } = await prisma.orgTask.updateMany({
    where: { id: found.task.id, status: "PENDING", assigneeId: user.id, selfAssigned: true },
    data: { assigneeId: null, selfAssigned: false, assignedById: null, reviewNote: null },
  });
  if (count === 0) return { ok: false, error: "Solo puedes soltar tareas que tomaste tú." };

  revalidateBoard();
  return { ok: true };
}

export interface OrgCompletionOutcome {
  xpDelta: number;
  achievements: string[];
  level: number;
  leveledUp: boolean;
}

/**
 * Completes a task in `from` status and pays its XP to `assigneeId`, once: the conditional update
 * makes a double click, or two reviewers approving at the same time, pay a single time.
 */
async function payCompletion(
  tx: Prisma.TransactionClient,
  taskId: string,
  assigneeId: string,
  reviewerId: string,
  from: "PENDING" | "IN_REVIEW",
): Promise<OrgCompletionOutcome | null> {
  const task = await tx.orgTask.findUniqueOrThrow({ where: { id: taskId }, select: { xpReward: true } });
  const now = new Date();
  const { count } = await tx.orgTask.updateMany({
    where: { id: taskId, status: from, assigneeId },
    data: {
      status: "COMPLETED",
      completedAt: now,
      completedById: assigneeId,
      reviewedById: reviewerId,
      reviewNote: null,
      awardedXp: task.xpReward,
    },
  });
  if (count === 0) return null;

  const { level, leveledUp } = await addUserXp(tx, assigneeId, task.xpReward, now);
  const achievements = await unlockAchievements(tx, assigneeId, level, now);
  return { xpDelta: task.xpReward, achievements, level, leveledUp };
}

export type SubmitOutcome =
  | { status: "IN_REVIEW"; reviewerName: string }
  | ({ status: "COMPLETED" } & OrgCompletionOutcome);

export interface ReviewerOption {
  userId: string;
  firstName: string;
  lastName: string;
  role: "OWNER" | "ADMIN";
}

/** Owners and admins the caller can send this task to for review, owner first. */
export async function getTaskReviewers(taskId: unknown): Promise<Result<{ reviewers: ReviewerOption[] }>> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;

  const rows = await prisma.membership.findMany({
    where: { organizationId: found.task.organizationId, role: { in: ["OWNER", "ADMIN"] }, userId: { not: user.id } },
    select: { role: true, user: { select: { id: true, firstName: true, lastName: true } } },
  });
  const reviewers = rows
    .filter((m): m is typeof m & { role: ReviewerOption["role"] } => canManageTasks(m.role))
    .map((m) => ({ userId: m.user.id, firstName: m.user.firstName, lastName: m.user.lastName, role: m.role }))
    .sort((a, b) => (a.role === b.role ? a.firstName.localeCompare(b.firstName, "es") : a.role === "OWNER" ? -1 : 1));
  return { ok: true, reviewers };
}

/**
 * The assignee finishes the task. Owners and admins are the reviewers, so their own tasks complete
 * (and pay) right away. A member's work goes to review: to the manager who assigned it while they can
 * still review, otherwise (e.g. a task taken from the pool) to the owner or admin they choose
 * (`reviewerId`). That reviewer is notified.
 */
export async function submitOrgTask(taskId: unknown, reviewerId?: unknown): Promise<Result<SubmitOutcome>> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (found.task.assigneeId !== user.id) return { ok: false, error: "Solo quien tiene la tarea puede entregarla." };
  const { organizationId } = found.task;

  try {
    if (canManageTasks(found.role)) {
      const outcome = await prisma.$transaction((tx) => payCompletion(tx, found.task.id, user.id, user.id, "PENDING"));
      if (!outcome) return { ok: false, error: "Esta tarea ya no está pendiente." };
      revalidateBoard();
      return { ok: true, status: "COMPLETED", ...outcome };
    }

    const assigner =
      !found.task.selfAssigned && found.task.assignedById
        ? await reviewerIn(organizationId, found.task.assignedById)
        : null;
    let reviewer = assigner;
    if (!reviewer) {
      if (reviewerId === undefined || reviewerId === null) {
        return { ok: false, needsReviewer: true, error: "Elige quién revisará la tarea." };
      }
      const chosen = taskIdSchema.safeParse(reviewerId);
      reviewer = chosen.success ? await reviewerIn(organizationId, chosen.data) : null;
      if (!reviewer) {
        return { ok: false, needsReviewer: true, error: "Esa persona ya no puede revisar tareas aquí. Elige a otra." };
      }
    }
    const { id: requestedReviewerId, firstName: reviewerName } = reviewer;

    const submitted = await prisma.$transaction(async (tx) => {
      const { count } = await tx.orgTask.updateMany({
        where: { id: found.task.id, status: "PENDING", assigneeId: user.id },
        data: { status: "IN_REVIEW", submittedAt: new Date(), reviewNote: null, requestedReviewerId },
      });
      if (count === 0) return false;
      await notifyReview(tx, {
        type: "ORG_TASK_SUBMITTED",
        userId: requestedReviewerId,
        organizationId,
        taskTitle: found.task.title,
        actorName: user.firstName,
      });
      return true;
    });
    if (!submitted) return { ok: false, error: "Esta tarea ya no está pendiente." };

    revalidateBoard();
    return { ok: true, status: "IN_REVIEW", reviewerName };
  } catch (error) {
    console.error("submitOrgTask failed", error);
    return GENERIC_ERROR;
  }
}

/** A manager accepts the work: the task completes and its XP goes to the member who did it. */
export async function approveOrgTask(taskId: unknown): Promise<Result<{ xpDelta: number }>> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (!canManageTasks(found.role)) return FORBIDDEN;
  const { assigneeId } = found.task;
  if (found.task.status !== "IN_REVIEW" || !assigneeId) return { ok: false, error: "Esta tarea no está en revisión." };

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const paid = await payCompletion(tx, found.task.id, assigneeId, user.id, "IN_REVIEW");
      if (paid) {
        await notifyReview(tx, {
          type: "ORG_TASK_APPROVED",
          userId: assigneeId,
          organizationId: found.task.organizationId,
          taskTitle: found.task.title,
          actorName: user.firstName,
          xp: paid.xpDelta,
          level: paid.leveledUp ? paid.level : null,
        });
      }
      return paid;
    });
    if (!outcome) return { ok: false, error: "Esta tarea no está en revisión." };
    revalidateBoard();
    return { ok: true, xpDelta: outcome.xpDelta };
  } catch (error) {
    console.error("approveOrgTask failed", error);
    return GENERIC_ERROR;
  }
}

/** A manager sends the work back to the same member, optionally saying what to change. No XP moves. */
export async function rejectOrgTask(taskId: unknown, note?: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (!canManageTasks(found.role)) return FORBIDDEN;
  const parsed = reviewNoteSchema.safeParse(note ?? undefined);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Nota no válida." };

  const { assigneeId } = found.task;
  const reviewNote = parsed.data ?? null;

  try {
    const sentBack = await prisma.$transaction(async (tx) => {
      const { count } = await tx.orgTask.updateMany({
        where: { id: found.task.id, status: "IN_REVIEW" },
        data: { status: "PENDING", submittedAt: null, reviewNote, reviewedById: user.id, requestedReviewerId: null },
      });
      if (count === 0) return false;
      if (assigneeId) {
        await notifyReview(tx, {
          type: "ORG_TASK_CHANGES_REQUESTED",
          userId: assigneeId,
          organizationId: found.task.organizationId,
          taskTitle: found.task.title,
          actorName: user.firstName,
          note: reviewNote,
        });
      }
      return true;
    });
    if (!sentBack) return { ok: false, error: "Esta tarea no está en revisión." };
  } catch (error) {
    console.error("rejectOrgTask failed", error);
    return GENERIC_ERROR;
  }

  revalidateBoard();
  return { ok: true };
}

/**
 * Managers send a completed task back to its assignee and take back the XP it paid.
 * The completer keeps a record of it in their history and, unless they reopened it themselves, gets a notice.
 */
export async function reopenOrgTask(taskId: unknown): Promise<Result> {
  const user = await requireUser();
  const found = await taskForMember(taskId, user.id);
  if (!found) return NOT_FOUND;
  if (!canManageTasks(found.role)) return FORBIDDEN;

  try {
    const reopened = await prisma.$transaction(async (tx) => {
      const task = await tx.orgTask.findUniqueOrThrow({
        where: { id: found.task.id },
        select: {
          status: true,
          title: true,
          difficulty: true,
          organizationId: true,
          completedAt: true,
          completedById: true,
          awardedXp: true,
        },
      });
      if (task.status !== "COMPLETED") return false;

      const { count } = await tx.orgTask.updateMany({
        where: { id: found.task.id, status: "COMPLETED" },
        data: {
          status: "PENDING",
          completedAt: null,
          completedById: null,
          submittedAt: null,
          reviewedById: null,
          requestedReviewerId: null,
          awardedXp: 0,
        },
      });
      if (count === 0) return false;

      // The completer may have deleted their account (SetNull); then there's no XP to take back nor anyone to tell.
      if (!task.completedById) return true;
      if (task.awardedXp > 0) await addUserXp(tx, task.completedById, -task.awardedXp);
      await tx.orgTaskReopening.create({
        data: {
          userId: task.completedById,
          reopenedById: user.id,
          organizationId: task.organizationId,
          taskTitle: task.title,
          difficulty: task.difficulty,
          xp: task.awardedXp,
          completedAt: task.completedAt ?? new Date(),
        },
      });
      if (task.completedById !== user.id) {
        await notifyReview(tx, {
          type: "ORG_TASK_REOPENED",
          userId: task.completedById,
          organizationId: task.organizationId,
          taskTitle: task.title,
          actorName: user.firstName,
          xp: task.awardedXp,
        });
      }
      return true;
    });
    if (!reopened) return { ok: false, error: "Esta tarea no está completada." };
  } catch (error) {
    console.error("reopenOrgTask failed", error);
    return GENERIC_ERROR;
  }

  revalidateBoard();
  return { ok: true };
}
