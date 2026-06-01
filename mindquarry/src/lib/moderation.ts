import type { Kysely } from "kysely";

import { isGlobalAdmin } from "./admin";
import { db, type Database } from "./db";
import { generateUUID } from "./utils";

export const REVIEW_MODE_NONE = "none";
export const REVIEW_MODE_QUERY = "query";
export const REVIEW_MODE_QUERY_AND_ANSWER = "query_and_answer";

export const REVIEW_MODE_OPTIONS = [
    REVIEW_MODE_NONE,
    REVIEW_MODE_QUERY,
    REVIEW_MODE_QUERY_AND_ANSWER,
] as const;

export type ReviewMode = typeof REVIEW_MODE_OPTIONS[number];

export type ResolvedPostingPolicy = {
    reviewMode: ReviewMode;
    canPostQueries: boolean;
    canPostAnswers: boolean;
    canSendMessages: boolean;
    canAccessQuarry: boolean;
    activeRestrictions: ActiveModerationRestriction[];
};

export const MODERATION_ACTION_BAN = "ban";
export const MODERATION_ACTION_SILENCE = "silence";
export const MODERATION_ACTION_REVIEW = "review";

export const MODERATION_ACTION_OPTIONS = [
    MODERATION_ACTION_BAN,
    MODERATION_ACTION_SILENCE,
    MODERATION_ACTION_REVIEW,
] as const;

export type ModerationActionType = typeof MODERATION_ACTION_OPTIONS[number];

export const MODERATION_STATUS_ACTIVE = "active";
export const MODERATION_STATUS_INACTIVE = "inactive";

export const MODERATION_DURATION_PRESETS = [
    { value: "1h", label: "1 hour" },
    { value: "6h", label: "6 hours" },
    { value: "24h", label: "24 hours" },
    { value: "7d", label: "7 days" },
    { value: "30d", label: "30 days" },
    { value: "perm", label: "Permanent" },
] as const;

export type ActiveModerationRestriction = {
    id: string;
    userId: string | null;
    quarryId: string | null;
    actionType: ModerationActionType;
    reason: string | null;
    adminNotes: string | null;
    reviewMode: ReviewMode;
    canPostQueries: boolean | null;
    canPostAnswers: boolean | null;
    appliesToMessaging: boolean;
    durationInput: string | null;
    status: string | null;
    timeoutUntil: Date | null;
    liftedAt: Date | null;
    liftedById: string | null;
    createdAt: Date | null;
};

type ModerationRestrictionRow = {
    id: string;
    user_id: string | null;
    quarry_id: string | null;
    reason: string | null;
    admin_notes: string | null;
    action_type: string | null;
    review_mode: string | null;
    can_post_queries: boolean | null;
    can_post_answers: boolean | null;
    applies_to_messaging: boolean | null;
    duration_input: string | null;
    status: string | null;
    timeout_until: Date | null;
    lifted_at: Date | null;
    lifted_by_id: string | null;
    created_at: Date | null;
};

type ModerationQueuePurgeCounts = {
    queryCount: number;
    answerCount: number;
    messageCount: number;
    totalCount: number;
};

type ParsedModerationDuration = {
    ok: boolean;
    normalizedInput: string | null;
    timeoutUntil: Date | null;
    isPermanent: boolean;
    error?: string;
};

type ModerationRestrictionSummary = {
    id: string;
    userId: string | null;
    quarryId: string | null;
    actionType: ModerationActionType;
    reason: string | null;
    adminNotes: string | null;
    durationInput: string | null;
    timeoutUntil: Date | null;
};

type PostingPolicyRow = {
    id: string;
    quarry_id: string | null;
    user_id: string | null;
    review_mode: string | null;
    can_post_queries: boolean | null;
    can_post_answers: boolean | null;
};

const DEFAULT_POSTING_POLICY: ResolvedPostingPolicy = {
    reviewMode: REVIEW_MODE_NONE,
    canPostQueries: true,
    canPostAnswers: true,
    canSendMessages: true,
    canAccessQuarry: true,
    activeRestrictions: [],
};

const DURATION_UNIT_ALIASES: Record<string, "second" | "minute" | "hour" | "day" | "week" | "month" | "year"> = {
    s: "second",
    sec: "second",
    secs: "second",
    second: "second",
    seconds: "second",
    m: "minute",
    min: "minute",
    mins: "minute",
    minute: "minute",
    minutes: "minute",
    h: "hour",
    hr: "hour",
    hrs: "hour",
    hour: "hour",
    hours: "hour",
    d: "day",
    day: "day",
    days: "day",
    w: "week",
    week: "week",
    weeks: "week",
    mo: "month",
    month: "month",
    months: "month",
    y: "year",
    year: "year",
    years: "year",
};

const REVIEW_MODE_ORDER: ReviewMode[] = [
    REVIEW_MODE_NONE,
    REVIEW_MODE_QUERY,
    REVIEW_MODE_QUERY_AND_ANSWER,
];

function normalizeReviewMode(value: string | null | undefined): ReviewMode {
    if (value === REVIEW_MODE_QUERY || value === REVIEW_MODE_QUERY_AND_ANSWER) {
        return value;
    }

    return REVIEW_MODE_NONE;
}

function applyPostingPolicy(base: ResolvedPostingPolicy, row: PostingPolicyRow | null | undefined): ResolvedPostingPolicy {
    if (!row) {
        return base;
    }

    return {
        reviewMode: normalizeReviewMode(row.review_mode) || base.reviewMode,
        canPostQueries: typeof row.can_post_queries === "boolean" ? row.can_post_queries : base.canPostQueries,
        canPostAnswers: typeof row.can_post_answers === "boolean" ? row.can_post_answers : base.canPostAnswers,
        canSendMessages: base.canSendMessages,
        canAccessQuarry: base.canAccessQuarry,
        activeRestrictions: base.activeRestrictions,
    };
}

function normalizeModerationActionType(value: string | null | undefined): ModerationActionType {
    if (value === MODERATION_ACTION_SILENCE || value === MODERATION_ACTION_REVIEW) {
        return value;
    }

    return MODERATION_ACTION_BAN;
}

function toActiveRestriction(row: ModerationRestrictionRow): ActiveModerationRestriction {
    return {
        id: row.id,
        userId: row.user_id,
        quarryId: row.quarry_id,
        actionType: normalizeModerationActionType(row.action_type),
        reason: row.reason,
        adminNotes: row.admin_notes,
        reviewMode: normalizeReviewMode(row.review_mode),
        canPostQueries: row.can_post_queries,
        canPostAnswers: row.can_post_answers,
        appliesToMessaging: Boolean(row.applies_to_messaging),
        durationInput: row.duration_input,
        status: row.status,
        timeoutUntil: row.timeout_until,
        liftedAt: row.lifted_at,
        liftedById: row.lifted_by_id,
        createdAt: row.created_at,
    };
}

function mergeReviewMode(current: ReviewMode, next: ReviewMode) {
    return REVIEW_MODE_ORDER[Math.max(REVIEW_MODE_ORDER.indexOf(current), REVIEW_MODE_ORDER.indexOf(next))] || current;
}

function applyActiveRestriction(base: ResolvedPostingPolicy, row: ActiveModerationRestriction, quarryId?: string | null): ResolvedPostingPolicy {
    const appliesToQuarry = row.quarryId === null || row.quarryId === (quarryId || null);
    if (!appliesToQuarry) {
        return base;
    }

    const nextPolicy: ResolvedPostingPolicy = {
        ...base,
        activeRestrictions: [...base.activeRestrictions, row],
    };

    if (row.reviewMode !== REVIEW_MODE_NONE) {
        nextPolicy.reviewMode = mergeReviewMode(nextPolicy.reviewMode, row.reviewMode);
    }

    if (typeof row.canPostQueries === "boolean") {
        nextPolicy.canPostQueries = nextPolicy.canPostQueries && row.canPostQueries;
    }

    if (typeof row.canPostAnswers === "boolean") {
        nextPolicy.canPostAnswers = nextPolicy.canPostAnswers && row.canPostAnswers;
    }

    if (row.actionType === MODERATION_ACTION_BAN) {
        nextPolicy.canPostQueries = false;
        nextPolicy.canPostAnswers = false;
        nextPolicy.canSendMessages = row.quarryId ? nextPolicy.canSendMessages : false;
        nextPolicy.canAccessQuarry = row.quarryId ? false : nextPolicy.canAccessQuarry;
    }

    if (row.actionType === MODERATION_ACTION_SILENCE) {
        nextPolicy.canPostQueries = false;
        nextPolicy.canPostAnswers = false;
        if (row.appliesToMessaging) {
            nextPolicy.canSendMessages = false;
        }
    }

    return nextPolicy;
}

function addDuration(baseDate: Date, amount: number, unit: "second" | "minute" | "hour" | "day" | "week" | "month" | "year") {
    const nextDate = new Date(baseDate);

    switch (unit) {
    case "second":
        nextDate.setSeconds(nextDate.getSeconds() + amount);
        return nextDate;
    case "minute":
        nextDate.setMinutes(nextDate.getMinutes() + amount);
        return nextDate;
    case "hour":
        nextDate.setHours(nextDate.getHours() + amount);
        return nextDate;
    case "day":
        nextDate.setDate(nextDate.getDate() + amount);
        return nextDate;
    case "week":
        nextDate.setDate(nextDate.getDate() + (amount * 7));
        return nextDate;
    case "month":
        nextDate.setMonth(nextDate.getMonth() + amount);
        return nextDate;
    case "year":
        nextDate.setFullYear(nextDate.getFullYear() + amount);
        return nextDate;
    }
}

function formatNormalizedDuration(amount: number, unit: "second" | "minute" | "hour" | "day" | "week" | "month" | "year") {
    switch (unit) {
    case "second":
        return `${amount}s`;
    case "minute":
        return `${amount}m`;
    case "hour":
        return `${amount}h`;
    case "day":
        return `${amount}d`;
    case "week":
        return `${amount}w`;
    case "month":
        return `${amount}mo`;
    case "year":
        return `${amount}y`;
    }
}

export function parseModerationDurationInput(rawInput: string | null | undefined, baseDate = new Date()): ParsedModerationDuration {
    const normalized = (rawInput || "").trim().toLowerCase();

    if (!normalized || normalized === "perm" || normalized === "permanent") {
        return {
            ok: true,
            normalizedInput: normalized === "" ? null : "perm",
            timeoutUntil: null,
            isPermanent: true,
        };
    }

    const match = normalized.match(/^(\d+)\s*(sec|secs|s|second|seconds|min|mins|m|minute|minutes|hr|hrs|h|hour|hours|day|days|d|week|weeks|w|month|months|mo|y|year|years)$/i);
    if (!match) {
        return {
            ok: false,
            normalizedInput: null,
            timeoutUntil: null,
            isPermanent: false,
            error: "Enter a duration like 30m, 12h, 7d, 3w, 2mo, or 1y, or use perm for permanent.",
        };
    }

    const amount = Number.parseInt(match[1], 10);
    const unit = DURATION_UNIT_ALIASES[match[2].toLowerCase()];
    if (!Number.isFinite(amount) || amount <= 0 || !unit) {
        return {
            ok: false,
            normalizedInput: null,
            timeoutUntil: null,
            isPermanent: false,
            error: "Moderation durations must be a positive number with a supported unit.",
        };
    }

    return {
        ok: true,
        normalizedInput: formatNormalizedDuration(amount, unit),
        timeoutUntil: addDuration(baseDate, amount, unit),
        isPermanent: false,
    };
}

export function formatModerationDurationLabel(durationInput: string | null | undefined, timeoutUntil: Date | null | undefined) {
    if (!durationInput && !timeoutUntil) {
        return "Permanent";
    }

    return durationInput || (timeoutUntil ? timeoutUntil.toLocaleString() : "Permanent");
}

export function describeModerationAction(actionType: string | null | undefined) {
    switch (normalizeModerationActionType(actionType)) {
    case MODERATION_ACTION_SILENCE:
        return "Silence";
    case MODERATION_ACTION_REVIEW:
        return "Force Review";
    default:
        return "Ban";
    }
}

export function getNextModerationActionType(actionType: string | null | undefined): ModerationActionType {
    switch (normalizeModerationActionType(actionType)) {
    case MODERATION_ACTION_REVIEW:
        return MODERATION_ACTION_SILENCE;
    case MODERATION_ACTION_SILENCE:
        return MODERATION_ACTION_BAN;
    default:
        return MODERATION_ACTION_BAN;
    }
}

export function getEscalatedDurationInput(actionType: string | null | undefined) {
    switch (normalizeModerationActionType(actionType)) {
    case MODERATION_ACTION_REVIEW:
        return "24h";
    case MODERATION_ACTION_SILENCE:
        return "7d";
    default:
        return "perm";
    }
}

async function getModerationRestrictionSummary(actionId: string) {
    const action = await db.selectFrom("bans_and_timeouts")
        .select([
            "id",
            "user_id",
            "quarry_id",
            "action_type",
            "reason",
            "admin_notes",
            "duration_input",
            "timeout_until",
        ])
        .where("id", "=", actionId)
        .executeTakeFirst();

    if (!action?.id) {
        return null;
    }

    return {
        id: action.id,
        userId: action.user_id,
        quarryId: action.quarry_id,
        actionType: normalizeModerationActionType(action.action_type),
        reason: action.reason,
        adminNotes: action.admin_notes,
        durationInput: action.duration_input,
        timeoutUntil: action.timeout_until,
    } satisfies ModerationRestrictionSummary;
}

export async function listActiveModerationRestrictions(options: {
    userId: string;
    quarryId?: string | null;
}) {
    const now = new Date();
    const rows = await db.selectFrom("bans_and_timeouts")
        .select([
            "id",
            "user_id",
            "quarry_id",
            "reason",
            "admin_notes",
            "action_type",
            "review_mode",
            "can_post_queries",
            "can_post_answers",
            "applies_to_messaging",
            "duration_input",
            "status",
            "timeout_until",
            "lifted_at",
            "lifted_by_id",
            "created_at",
        ])
        .where("user_id", "=", options.userId)
        .where("status", "=", MODERATION_STATUS_ACTIVE)
        .where("lifted_at", "is", null)
        .where((eb) => eb.or([
            eb("timeout_until", "is", null),
            eb("timeout_until", ">", now),
        ]))
        .where((eb) => options.quarryId
            ? eb.or([
                eb("quarry_id", "is", null),
                eb("quarry_id", "=", options.quarryId),
            ])
            : eb("quarry_id", "is", null))
        .orderBy("created_at", "desc")
        .execute();

    return rows.map(toActiveRestriction);
}

export async function canSendMessages(userId: string) {
    const [userRecord, restrictions] = await Promise.all([
        db.selectFrom("user")
            .select(["banned", "banExpires"])
            .where("id", "=", userId)
            .executeTakeFirst(),
        listActiveModerationRestrictions({ userId }),
    ]);

    if (userRecord?.banned && (!userRecord.banExpires || userRecord.banExpires > new Date())) {
        return false;
    }

    return restrictions.every((restriction) => !(restriction.actionType === MODERATION_ACTION_SILENCE && restriction.appliesToMessaging));
}

async function collectModerationQueueTargets(database: Kysely<Database>, options: {
    targetUserId: string;
    quarryId?: string | null;
}) {
    const reportedRows = await database.selectFrom("user_reports")
        .select(["target_id", "target_type"])
        .where("reported_id", "=", options.targetUserId)
        .where((eb) => eb.or([
            eb("status", "=", "pending"),
            eb("status", "=", "escalated"),
        ]))
        .where((eb) => options.quarryId
            ? eb("quarry_id", "=", options.quarryId)
            : eb.or([
                eb("quarry_id", "is", null),
                eb("quarry_id", "is not", null),
            ]))
        .execute();

    const pendingQueries = await database.selectFrom("queries")
        .select("id")
        .where("user_id", "=", options.targetUserId)
        .where("validation_status", "=", "pending")
        .where("is_hidden", "=", false)
        .where((eb) => options.quarryId ? eb("quarry_id", "=", options.quarryId) : eb.or([
            eb("quarry_id", "is", null),
            eb("quarry_id", "is not", null),
        ]))
        .execute();

    const pendingAnswers = await database.selectFrom("answers")
        .innerJoin("queries", "queries.id", "answers.query_id")
        .select("answers.id")
        .where("answers.user_id", "=", options.targetUserId)
        .where("answers.validation_status", "=", "pending")
        .where("answers.is_hidden", "=", false)
        .where((eb) => options.quarryId ? eb("queries.quarry_id", "=", options.quarryId) : eb.or([
            eb("queries.quarry_id", "is", null),
            eb("queries.quarry_id", "is not", null),
        ]))
        .execute();

    const queryIds = new Set<string>(pendingQueries.map((row) => row.id));
    const answerIds = new Set<string>(pendingAnswers.map((row) => row.id));
    const messageIds = new Set<string>();

    for (const row of reportedRows) {
        if (!row.target_id) {
            continue;
        }

        if (row.target_type === "query") {
            queryIds.add(row.target_id);
        } else if (row.target_type === "answer") {
            answerIds.add(row.target_id);
        } else if (row.target_type === "message") {
            messageIds.add(row.target_id);
        }
    }

    return {
        queryIds: Array.from(queryIds),
        answerIds: Array.from(answerIds),
        messageIds: Array.from(messageIds),
    };
}

export async function countPurgeableModerationQueueItems(options: {
    targetUserId: string;
    quarryId?: string | null;
}) {
    const targets = await collectModerationQueueTargets(db, options);

    return {
        queryCount: targets.queryIds.length,
        answerCount: targets.answerIds.length,
        messageCount: targets.messageIds.length,
        totalCount: targets.queryIds.length + targets.answerIds.length + targets.messageIds.length,
    } satisfies ModerationQueuePurgeCounts;
}

async function purgeModerationQueueItemsInDatabase(database: Kysely<Database>, options: {
    actorUserId: string;
    targetUserId: string;
    quarryId?: string | null;
}) {
    const targets = await collectModerationQueueTargets(database, {
        targetUserId: options.targetUserId,
        quarryId: options.quarryId,
    });
    const hiddenAt = new Date();

    if (targets.queryIds.length > 0) {
        await database.updateTable("queries")
            .set({
                is_hidden: true,
                hidden_at: hiddenAt,
                hidden_by_id: options.actorUserId,
            })
            .where("id", "in", targets.queryIds)
            .execute();
    }

    if (targets.answerIds.length > 0) {
        await database.updateTable("answers")
            .set({
                is_hidden: true,
                hidden_at: hiddenAt,
                hidden_by_id: options.actorUserId,
            })
            .where("id", "in", targets.answerIds)
            .execute();
    }

    if (targets.messageIds.length > 0) {
        await database.updateTable("messages")
            .set({
                is_hidden: true,
                hidden_at: hiddenAt,
                hidden_by_id: options.actorUserId,
            })
            .where("id", "in", targets.messageIds)
            .execute();
    }

    await database.updateTable("user_reports")
        .set({ status: "actioned" })
        .where("reported_id", "=", options.targetUserId)
        .where((eb) => eb.or([
            eb("status", "=", "pending"),
            eb("status", "=", "escalated"),
        ]))
        .where((eb) => options.quarryId ? eb("quarry_id", "=", options.quarryId) : eb.or([
            eb("quarry_id", "is", null),
            eb("quarry_id", "is not", null),
        ]))
        .execute();

    return {
        queryCount: targets.queryIds.length,
        answerCount: targets.answerIds.length,
        messageCount: targets.messageIds.length,
        totalCount: targets.queryIds.length + targets.answerIds.length + targets.messageIds.length,
    } satisfies ModerationQueuePurgeCounts;
}

export async function applyModerationAction(options: {
    actorUserId: string;
    targetUserId: string;
    quarryId?: string | null;
    actionType: ModerationActionType;
    durationInput?: string | null;
    reason?: string | null;
    adminNotes?: string | null;
    reviewMode?: string | null;
    purgeQueue?: boolean;
}) {
    const duration = parseModerationDurationInput(options.durationInput);
    if (!duration.ok) {
        return { ok: false, error: duration.error || "Invalid duration." };
    }

    const actionType = normalizeModerationActionType(options.actionType);
    const now = new Date();
    const quarryId = options.quarryId || null;
    const targetValidation = await validateModerationTarget({
        actorUserId: options.actorUserId,
        targetUserId: options.targetUserId,
        quarryId,
    });
    if (!targetValidation.ok) {
        return { ok: false, error: targetValidation.error };
    }

    const reviewMode = actionType === MODERATION_ACTION_REVIEW
        ? REVIEW_MODE_QUERY_AND_ANSWER
        : normalizeReviewMode(options.reviewMode);
    const canPostQueries = actionType === MODERATION_ACTION_REVIEW ? true : false;
    const canPostAnswers = actionType === MODERATION_ACTION_REVIEW ? true : false;
    const appliesToMessaging = !quarryId && actionType === MODERATION_ACTION_SILENCE;

    const result = await db.transaction().execute(async (trx) => {
        await trx.updateTable("bans_and_timeouts")
            .set({
                status: MODERATION_STATUS_INACTIVE,
                lifted_at: now,
                lifted_by_id: options.actorUserId,
            })
            .where("user_id", "=", options.targetUserId)
            .where((eb) => quarryId ? eb("quarry_id", "=", quarryId) : eb("quarry_id", "is", null))
            .where("status", "=", MODERATION_STATUS_ACTIVE)
            .where("lifted_at", "is", null)
            .where("action_type", "=", actionType)
            .execute();

        const inserted = await trx.insertInto("bans_and_timeouts")
            .values({
                id: generateUUID(),
                user_id: options.targetUserId,
                quarry_id: quarryId,
                issued_by_id: options.actorUserId,
                reason: options.reason || null,
                admin_notes: options.adminNotes || null,
                action_type: actionType,
                review_mode: reviewMode,
                can_post_queries: canPostQueries,
                can_post_answers: canPostAnswers,
                applies_to_messaging: appliesToMessaging,
                duration_input: duration.normalizedInput,
                status: MODERATION_STATUS_ACTIVE,
                timeout_until: duration.timeoutUntil,
            })
            .returning("id")
            .executeTakeFirst();

        if (!quarryId && actionType === MODERATION_ACTION_BAN) {
            await trx.updateTable("user")
                .set({
                    banned: true,
                    banReason: options.reason || options.adminNotes || "Platform moderation action",
                    banExpires: duration.timeoutUntil,
                })
                .where("id", "=", options.targetUserId)
                .execute();
        }

        const purgeCounts = options.purgeQueue
            ? await purgeModerationQueueItemsInDatabase(trx, {
                actorUserId: options.actorUserId,
                targetUserId: options.targetUserId,
                quarryId,
            })
            : { queryCount: 0, answerCount: 0, messageCount: 0, totalCount: 0 };

        return {
            restrictionId: inserted?.id || null,
            purgeCounts,
            timeoutUntil: duration.timeoutUntil,
        };
    });

    return {
        ok: true,
        restrictionId: result.restrictionId,
        purgeCounts: result.purgeCounts,
        timeoutUntil: result.timeoutUntil,
        durationInput: duration.normalizedInput,
    };
}

export async function liftModerationAction(options: {
    actorUserId: string;
    actionId: string;
}) {
    const now = new Date();
    const action = await db.selectFrom("bans_and_timeouts")
        .select(["id", "user_id", "quarry_id", "action_type"])
        .where("id", "=", options.actionId)
        .executeTakeFirst();

    if (!action?.id) {
        return { ok: false, error: "Moderation action not found." };
    }

    await db.updateTable("bans_and_timeouts")
        .set({
            status: MODERATION_STATUS_INACTIVE,
            lifted_at: now,
            lifted_by_id: options.actorUserId,
        })
        .where("id", "=", options.actionId)
        .execute();

    if (!action.quarry_id && normalizeModerationActionType(action.action_type) === MODERATION_ACTION_BAN && action.user_id) {
        const remainingGlobalBan = await db.selectFrom("bans_and_timeouts")
            .select("id")
            .where("user_id", "=", action.user_id)
            .where("quarry_id", "is", null)
            .where("action_type", "=", MODERATION_ACTION_BAN)
            .where("status", "=", MODERATION_STATUS_ACTIVE)
            .where("lifted_at", "is", null)
            .where((eb) => eb.or([
                eb("timeout_until", "is", null),
                eb("timeout_until", ">", now),
            ]))
            .executeTakeFirst();

        if (!remainingGlobalBan) {
            await db.updateTable("user")
                .set({
                    banned: false,
                    banReason: null,
                    banExpires: null,
                })
                .where("id", "=", action.user_id)
                .execute();
        }
    }

    return { ok: true };
}

export async function extendModerationAction(options: {
    actorUserId: string;
    actionId: string;
    durationInput: string;
}) {
    const existing = await getModerationRestrictionSummary(options.actionId);
    if (!existing?.id || !existing.userId) {
        return { ok: false, error: "Moderation action not found." };
    }

    if (!existing.timeoutUntil && (!existing.durationInput || existing.durationInput === "perm")) {
        return { ok: false, error: "Permanent moderation actions do not need an extension." };
    }

    const targetValidation = await validateModerationTarget({
        actorUserId: options.actorUserId,
        targetUserId: existing.userId,
        quarryId: existing.quarryId,
    });
    if (!targetValidation.ok) {
        return { ok: false, error: targetValidation.error };
    }

    const baseDate = existing.timeoutUntil && existing.timeoutUntil > new Date()
        ? existing.timeoutUntil
        : new Date();
    const parsed = parseModerationDurationInput(options.durationInput, baseDate);
    if (!parsed.ok) {
        return { ok: false, error: parsed.error || "Invalid duration." };
    }

    await liftModerationAction({
        actorUserId: options.actorUserId,
        actionId: existing.id,
    });

    return applyModerationAction({
        actorUserId: options.actorUserId,
        targetUserId: existing.userId,
        quarryId: existing.quarryId,
        actionType: existing.actionType,
        durationInput: parsed.normalizedInput,
        reason: existing.reason,
        adminNotes: existing.adminNotes,
    });
}

export async function escalateModerationAction(options: {
    actorUserId: string;
    actionId: string;
    nextActionType?: ModerationActionType;
    durationInput?: string;
}) {
    const existing = await getModerationRestrictionSummary(options.actionId);
    if (!existing?.id || !existing.userId) {
        return { ok: false, error: "Moderation action not found." };
    }

    const nextActionType = options.nextActionType || getNextModerationActionType(existing.actionType);
    const durationInput = options.durationInput || getEscalatedDurationInput(existing.actionType);

    const targetValidation = await validateModerationTarget({
        actorUserId: options.actorUserId,
        targetUserId: existing.userId,
        quarryId: existing.quarryId,
    });
    if (!targetValidation.ok) {
        return { ok: false, error: targetValidation.error };
    }

    await liftModerationAction({
        actorUserId: options.actorUserId,
        actionId: existing.id,
    });

    return applyModerationAction({
        actorUserId: options.actorUserId,
        targetUserId: existing.userId,
        quarryId: existing.quarryId,
        actionType: nextActionType,
        durationInput,
        reason: existing.reason,
        adminNotes: existing.adminNotes,
    });
}

export function resolvePostingPolicyRows(rows: {
    instanceDefault?: PostingPolicyRow | null;
    quarryDefault?: PostingPolicyRow | null;
    instanceUser?: PostingPolicyRow | null;
    quarryUser?: PostingPolicyRow | null;
}) {
    return [rows.instanceDefault, rows.quarryDefault, rows.instanceUser, rows.quarryUser]
        .reduce((current, row) => applyPostingPolicy(current, row), DEFAULT_POSTING_POLICY);
}

export async function getQuarryMembershipRole(quarryId: string, userId: string) {
    const membership = await db.selectFrom("quarry_members")
        .select("role")
        .where("quarry_id", "=", quarryId)
        .where("user_id", "=", userId)
        .executeTakeFirst();

    return membership?.role || null;
}

export function canAdministerQuarry(role: string | null | undefined, viewerIsGlobalAdmin = false) {
    return viewerIsGlobalAdmin || role === "admin";
}

export function canModerateQuarry(role: string | null | undefined, viewerIsGlobalAdmin = false) {
    return viewerIsGlobalAdmin || role === "admin" || role === "moderator";
}

export function getQuarryStaffRank(role: string | null | undefined) {
    if (role === "admin") {
        return 2;
    }

    if (role === "moderator") {
        return 1;
    }

    return 0;
}

export function canApplyModerationToTarget(options: {
    actorIsGlobalAdmin?: boolean;
    targetIsGlobalAdmin?: boolean;
    actorQuarryRole?: string | null;
    targetQuarryRole?: string | null;
}) {
    if (options.targetIsGlobalAdmin) {
        return false;
    }

    if (options.actorIsGlobalAdmin) {
        return true;
    }

    const actorRank = getQuarryStaffRank(options.actorQuarryRole);
    const targetRank = getQuarryStaffRank(options.targetQuarryRole);

    if (actorRank === 0) {
        return false;
    }

    if (targetRank === 0) {
        return true;
    }

    return actorRank > targetRank;
}

async function validateModerationTarget(options: {
    actorUserId: string;
    targetUserId: string;
    quarryId?: string | null;
}) {
    const quarryId = options.quarryId || null;
    const [actorIsGlobalAdmin, targetIsGlobalAdmin, actorQuarryRole, targetQuarryRole] = await Promise.all([
        isGlobalAdmin(options.actorUserId),
        isGlobalAdmin(options.targetUserId),
        quarryId ? getQuarryMembershipRole(quarryId, options.actorUserId) : Promise.resolve(null),
        quarryId ? getQuarryMembershipRole(quarryId, options.targetUserId) : Promise.resolve(null),
    ]);

    if (!canApplyModerationToTarget({
        actorIsGlobalAdmin,
        targetIsGlobalAdmin,
        actorQuarryRole,
        targetQuarryRole,
    })) {
        return { ok: false, error: "protected-target" } as const;
    }

    return { ok: true } as const;
}

export function shouldReviewQuery(policy: ResolvedPostingPolicy) {
    return policy.reviewMode === REVIEW_MODE_QUERY || policy.reviewMode === REVIEW_MODE_QUERY_AND_ANSWER;
}

export function shouldReviewAnswer(policy: ResolvedPostingPolicy) {
    return policy.reviewMode === REVIEW_MODE_QUERY_AND_ANSWER;
}

export async function getEffectivePostingPolicy(options: {
    quarryId: string;
    userId: string;
}) {
    if (await isGlobalAdmin(options.userId)) {
        return DEFAULT_POSTING_POLICY;
    }

    const [instanceDefault, quarryDefault, instanceUser, quarryUser, quarry, activeRestrictions] = await Promise.all([
        db.selectFrom("posting_policies")
            .select(["id", "quarry_id", "user_id", "review_mode", "can_post_queries", "can_post_answers"])
            .where("quarry_id", "is", null)
            .where("user_id", "is", null)
            .executeTakeFirst(),
        db.selectFrom("posting_policies")
            .select(["id", "quarry_id", "user_id", "review_mode", "can_post_queries", "can_post_answers"])
            .where("quarry_id", "=", options.quarryId)
            .where("user_id", "is", null)
            .executeTakeFirst(),
        db.selectFrom("posting_policies")
            .select(["id", "quarry_id", "user_id", "review_mode", "can_post_queries", "can_post_answers"])
            .where("quarry_id", "is", null)
            .where("user_id", "=", options.userId)
            .executeTakeFirst(),
        db.selectFrom("posting_policies")
            .select(["id", "quarry_id", "user_id", "review_mode", "can_post_queries", "can_post_answers"])
            .where("quarry_id", "=", options.quarryId)
            .where("user_id", "=", options.userId)
            .executeTakeFirst(),
        db.selectFrom("quarries")
            .select(["id", "content_review_mode"])
            .where("id", "=", options.quarryId)
            .executeTakeFirst(),
        listActiveModerationRestrictions({
            userId: options.userId,
            quarryId: options.quarryId,
        }),
    ]);

    const resolvedPolicy = resolvePostingPolicyRows({
        instanceDefault,
        quarryDefault: quarryDefault || (quarry ? {
            id: `quarry-default:${quarry.id}`,
            quarry_id: quarry.id,
            user_id: null,
            review_mode: quarry.content_review_mode || REVIEW_MODE_NONE,
            can_post_queries: true,
            can_post_answers: true,
        } : null),
        instanceUser,
        quarryUser,
    });

    return activeRestrictions.reduce(
        (current, row) => applyActiveRestriction(current, row, options.quarryId),
        resolvedPolicy,
    );
}

export async function upsertPostingPolicy(options: {
    actorUserId: string;
    quarryId?: string | null;
    userId?: string | null;
    reviewMode: string;
    canPostQueries: boolean;
    canPostAnswers: boolean;
}) {
    const quarryId = options.quarryId || null;
    const userId = options.userId || null;
    const reviewMode = normalizeReviewMode(options.reviewMode);

    const existing = await db.selectFrom("posting_policies")
        .select("id")
        .where((eb) => userId
            ? eb.and([
                quarryId ? eb("quarry_id", "=", quarryId) : eb("quarry_id", "is", null),
                eb("user_id", "=", userId),
            ])
            : eb.and([
                quarryId ? eb("quarry_id", "=", quarryId) : eb("quarry_id", "is", null),
                eb("user_id", "is", null),
            ]))
        .executeTakeFirst();

    if (existing?.id) {
        await db.updateTable("posting_policies")
            .set({
                review_mode: reviewMode,
                can_post_queries: options.canPostQueries,
                can_post_answers: options.canPostAnswers,
                updated_by_id: options.actorUserId,
                updated_at: new Date(),
            })
            .where("id", "=", existing.id)
            .execute();

        return existing.id;
    }

    const inserted = await db.insertInto("posting_policies")
        .values({
            id: generateUUID(),
            quarry_id: quarryId,
            user_id: userId,
            review_mode: reviewMode,
            can_post_queries: options.canPostQueries,
            can_post_answers: options.canPostAnswers,
            created_by_id: options.actorUserId,
            updated_by_id: options.actorUserId,
        })
        .returning("id")
        .executeTakeFirst();

    return inserted?.id || null;
}

export async function listPostingPolicies(options: {
    quarryId?: string | null;
}) {
    const quarryId = options.quarryId || null;

    return db.selectFrom("posting_policies")
        .leftJoin("user", "user.id", "posting_policies.user_id")
        .select([
            "posting_policies.id",
            "posting_policies.quarry_id",
            "posting_policies.user_id",
            "posting_policies.review_mode",
            "posting_policies.can_post_queries",
            "posting_policies.can_post_answers",
            "posting_policies.created_at",
            "posting_policies.updated_at",
            "user.name",
            "user.displayUsername",
            "user.username",
        ])
        .where(quarryId ? "posting_policies.quarry_id" : "posting_policies.quarry_id", quarryId ? "=" : "is", quarryId)
        .orderBy("posting_policies.user_id", "asc")
        .execute();
}