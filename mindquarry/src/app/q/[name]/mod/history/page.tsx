import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import {
    canModerateQuarry,
    describeModerationAction,
    escalateModerationAction,
    extendModerationAction,
    formatModerationDurationLabel,
    getEscalatedDurationInput,
    getNextModerationActionType,
    liftModerationAction,
    type ModerationActionType,
} from "@/lib/moderation";
import { generateUUID } from "@/lib/utils";
import { isGlobalAdmin } from "@/lib/admin";
import { escalateModeratedUserToInstance } from "@/lib/reports";
import { isRateLimited } from "@/lib/rateLimit";
import { MindQuarryConfig } from "@/lib/config";
import { SecurityRateLimits } from "@/lib/security";

function getSeverityButtonLabel(actionType: string | null, durationInput: string | null) {
    const nextAction = getNextModerationActionType(actionType);

    if (actionType === "ban") {
        if (durationInput === "perm" || !durationInput) {
            return null;
        }

        return "Make permanent";
    }

    if (nextAction === "silence") {
        return `Upgrade to silence (${getEscalatedDurationInput(actionType)})`;
    }

    return `Upgrade to ban (${getEscalatedDurationInput(actionType)})`;
}

export default async function QuarryModHistoryPage({
    params,
    searchParams,
}: {
    params: Promise<{ name: string }>;
    searchParams?: Promise<{ status?: string }>;
}) {
    const rawHeaders = await headers();
    const session = await auth.api.getSession({ headers: rawHeaders });
    if (!session?.user) redirect("/login");

    const resolvedParams = await params;
    const resolvedSearchParams = searchParams ? await searchParams : {};
    const quarry = await db.selectFrom("quarries").selectAll().where("name", "=", resolvedParams.name).executeTakeFirst();
    if (!quarry) return notFound();
    const viewerIsGlobalAdmin = await isGlobalAdmin(session.user.id);

    const membership = await db.selectFrom("quarry_members")
        .selectAll()
        .where("quarry_id", "=", quarry.id)
        .where("user_id", "=", session.user.id)
        .executeTakeFirst();
    if (!canModerateQuarry(membership?.role, viewerIsGlobalAdmin)) {
        return (
            <div className="max-w-4xl mx-auto mt-12 p-6 bg-card border rounded shadow">
                <h1 className="text-2xl font-bold text-red-500">Access Denied</h1>
            </div>
        );
    }

    const statusMessage = (() => {
        switch (resolvedSearchParams.status) {
        case "lifted":
            return { tone: "sky", message: "Moderation action reversed." };
        case "extended":
            return { tone: "sky", message: "Moderation action extended." };
        case "escalated":
            return { tone: "sky", message: "Moderation action escalated." };
        case "sent-to-instance":
            return { tone: "sky", message: "The user was escalated to instance admins." };
        case "invalid":
            return { tone: "red", message: "That moderation action could not be updated." };
        case "protected-target":
            return { tone: "red", message: "You cannot intensify or extend actions against protected quarry staff or instance admins." };
        default:
            return null;
        }
    })();

    const [queries, answers, actions, restrictions] = await Promise.all([
        db.selectFrom("queries")
            .leftJoin("user", "user.id", "queries.user_id")
            .select([
                "queries.id",
                "queries.title",
                "queries.body",
                "queries.hidden_at",
                "queries.created_at",
                "user.name",
                "user.displayUsername",
                "user.username",
            ])
            .where("quarry_id", "=", quarry.id)
            .where("is_hidden", "=", true)
            .orderBy("hidden_at", "desc")
            .execute(),
        db.selectFrom("answers")
            .innerJoin("queries", "queries.id", "answers.query_id")
            .leftJoin("user", "user.id", "answers.user_id")
            .select([
                "answers.id",
                "answers.body",
                "answers.hidden_at",
                "queries.title as query_title",
                "user.name",
                "user.displayUsername",
                "user.username",
            ])
            .where("queries.quarry_id", "=", quarry.id)
            .where("answers.is_hidden", "=", true)
            .orderBy("answers.hidden_at", "desc")
            .execute(),
        db.selectFrom("mod_actions")
            .leftJoin("user", "user.id", "mod_actions.moderator_id")
            .select([
                "mod_actions.id",
                "mod_actions.target_type",
                "mod_actions.target_id",
                "mod_actions.action_type",
                "mod_actions.created_at",
                "user.name",
                "user.displayUsername",
                "user.username",
            ])
            .where("mod_actions.quarry_id", "=", quarry.id)
            .orderBy("mod_actions.created_at", "desc")
            .execute(),
        db.selectFrom("bans_and_timeouts")
            .leftJoin("user as target_user", "target_user.id", "bans_and_timeouts.user_id")
            .leftJoin("user as issuer_user", "issuer_user.id", "bans_and_timeouts.issued_by_id")
            .select([
                "bans_and_timeouts.id",
                "bans_and_timeouts.user_id",
                "bans_and_timeouts.action_type",
                "bans_and_timeouts.reason",
                "bans_and_timeouts.admin_notes",
                "bans_and_timeouts.duration_input",
                "bans_and_timeouts.timeout_until",
                "bans_and_timeouts.status",
                "bans_and_timeouts.lifted_at",
                "bans_and_timeouts.created_at",
                "target_user.name as target_name",
                "target_user.displayUsername as target_display_username",
                "target_user.username as target_username",
                "issuer_user.displayUsername as issuer_display_username",
                "issuer_user.username as issuer_username",
            ])
            .where("bans_and_timeouts.quarry_id", "=", quarry.id)
            .orderBy("bans_and_timeouts.created_at", "desc")
            .limit(100)
            .execute(),
    ]);
    const now = new Date();
    const activeRestrictions = restrictions.filter((restriction) => restriction.status === "active"
        && !restriction.lifted_at
        && (!restriction.timeout_until || restriction.timeout_until > now));
    const historyRestrictions = restrictions.filter((restriction) => restriction.status !== "active"
        || Boolean(restriction.lifted_at)
        || Boolean(restriction.timeout_until && restriction.timeout_until <= now));

    async function revertHidden(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user) return;
        const viewerIsGlobalAdmin = await isGlobalAdmin(session.user.id);
        const membership = await db.selectFrom("quarry_members").selectAll().where("quarry_id", "=", quarry!.id).where("user_id", "=", session.user.id).executeTakeFirst();
        if (!canModerateQuarry(membership?.role, viewerIsGlobalAdmin)) return;
        if (isRateLimited(session.user.id, `revert_hidden_quarry_content:${quarry!.id}`, SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const id = formData.get("id") as string;
        const targetType = formData.get("target_type") as string;

        if (targetType === "answer") {
            await db.updateTable("answers").set({ is_hidden: false, hidden_at: null, hidden_by_id: null }).where("id", "=", id).execute();
        } else {
            await db.updateTable("queries").set({ is_hidden: false, hidden_at: null, hidden_by_id: null }).where("id", "=", id).execute();
        }

        await db.insertInto("mod_actions").values({
            id: generateUUID(),
            quarry_id: quarry!.id,
            moderator_id: session.user.id,
            target_type: targetType,
            target_id: id,
            action_type: "unhide_content",
        }).execute();

        revalidatePath(`/q/${quarry!.name}/mod/history`);
    }

    async function reverseRestriction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user) return;
        const viewerIsGlobalAdmin = await isGlobalAdmin(session.user.id);
        const membership = await db.selectFrom("quarry_members").selectAll().where("quarry_id", "=", quarry!.id).where("user_id", "=", session.user.id).executeTakeFirst();
        if (!canModerateQuarry(membership?.role, viewerIsGlobalAdmin)) return;
        if (isRateLimited(session.user.id, `reverse_quarry_restriction:${quarry!.id}`, SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const actionId = (formData.get("action_id") as string) || "";
        if (!actionId) {
            redirect(`/q/${quarry!.name}/mod/history?status=invalid`);
        }

        await liftModerationAction({ actorUserId: session.user.id, actionId });
        revalidatePath(`/q/${quarry!.name}/mod/history`);
        revalidatePath(`/q/${quarry!.name}/settings`);
        redirect(`/q/${quarry!.name}/mod/history?status=lifted`);
    }

    async function extendRestriction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user) return;
        const viewerIsGlobalAdmin = await isGlobalAdmin(session.user.id);
        const membership = await db.selectFrom("quarry_members").selectAll().where("quarry_id", "=", quarry!.id).where("user_id", "=", session.user.id).executeTakeFirst();
        if (!canModerateQuarry(membership?.role, viewerIsGlobalAdmin)) return;
        if (isRateLimited(session.user.id, `extend_quarry_restriction:${quarry!.id}`, SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const actionId = (formData.get("action_id") as string) || "";
        const result = await extendModerationAction({
            actorUserId: session.user.id,
            actionId,
            durationInput: "24h",
        });

        if (!result.ok) {
            if (result.error === "protected-target") {
                redirect(`/q/${quarry!.name}/mod/history?status=protected-target`);
            }

            redirect(`/q/${quarry!.name}/mod/history?status=invalid`);
        }

        revalidatePath(`/q/${quarry!.name}/mod/history`);
        revalidatePath(`/q/${quarry!.name}/settings`);
        redirect(`/q/${quarry!.name}/mod/history?status=extended`);
    }

    async function intensifyRestriction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user) return;
        const viewerIsGlobalAdmin = await isGlobalAdmin(session.user.id);
        const membership = await db.selectFrom("quarry_members").selectAll().where("quarry_id", "=", quarry!.id).where("user_id", "=", session.user.id).executeTakeFirst();
        if (!canModerateQuarry(membership?.role, viewerIsGlobalAdmin)) return;
        if (isRateLimited(session.user.id, `intensify_quarry_restriction:${quarry!.id}`, SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const actionId = (formData.get("action_id") as string) || "";
        const nextActionType = (formData.get("next_action_type") as string) as ModerationActionType;
        const durationInput = (formData.get("duration_input") as string) || "perm";
        const result = await escalateModerationAction({
            actorUserId: session.user.id,
            actionId,
            nextActionType,
            durationInput,
        });

        if (!result.ok) {
            if (result.error === "protected-target") {
                redirect(`/q/${quarry!.name}/mod/history?status=protected-target`);
            }

            redirect(`/q/${quarry!.name}/mod/history?status=invalid`);
        }

        revalidatePath(`/q/${quarry!.name}/mod/history`);
        revalidatePath(`/q/${quarry!.name}/settings`);
        redirect(`/q/${quarry!.name}/mod/history?status=escalated`);
    }

    async function escalateRestrictionToInstance(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user) return;
        const viewerIsGlobalAdmin = await isGlobalAdmin(session.user.id);
        const membership = await db.selectFrom("quarry_members").selectAll().where("quarry_id", "=", quarry!.id).where("user_id", "=", session.user.id).executeTakeFirst();
        if (!canModerateQuarry(membership?.role, viewerIsGlobalAdmin)) return;
        if (isRateLimited(session.user.id, `escalate_quarry_user_to_instance:${quarry!.id}`, SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const targetUserId = (formData.get("user_id") as string) || "";
        const reason = (formData.get("reason") as string) || `A moderator in q/${quarry!.name} escalated this user for instance review.`;
        if (!targetUserId) {
            redirect(`/q/${quarry!.name}/mod/history?status=invalid`);
        }

        await escalateModeratedUserToInstance({
            quarryId: quarry!.id,
            quarryName: quarry!.name || resolvedParams.name,
            targetUserId,
            actorUserId: session.user.id,
            reason,
        });

        await db.insertInto("mod_actions").values({
            id: generateUUID(),
            quarry_id: quarry!.id,
            moderator_id: session.user.id,
            target_type: "user",
            target_id: null,
            action_type: "escalate_user_to_instance",
        }).execute();

        revalidatePath(`/q/${quarry!.name}/mod/history`);
        redirect(`/q/${quarry!.name}/mod/history?status=sent-to-instance`);
    }

    return (
        <div className="page-shell max-w-6xl">
            <Link href={`/q/${quarry.name}/mod/queue`} className="soft-button mb-4 gap-2 rounded-full px-4 py-2">&larr; Back to Queue</Link>

            <div className="soft-panel p-6 sm:p-8">
                <div className="mb-8 border-b border-border/70 pb-6">
                    <p className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-sky-600 dark:text-sky-400">Moderation</p>
                    <h1 className="font-display mt-2 text-3xl font-semibold tracking-tight">History</h1>
                </div>

                {statusMessage && (
                    <div className={statusMessage.tone === "red"
                        ? "mb-6 rounded-[20px] border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600"
                        : "mb-6 rounded-[20px] border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm font-semibold text-sky-700 dark:text-sky-300"}>
                        {statusMessage.message}
                    </div>
                )}

                <div className="space-y-6">
                    <section className="space-y-4">
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Active Restrictions</h2>
                        {activeRestrictions.length === 0 && <div className="rounded-3xl border border-dashed border-border/80 bg-muted/20 p-6 text-sm font-semibold text-muted-foreground">No active quarry-specific restrictions.</div>}
                        {activeRestrictions.map((restriction) => {
                            const severityLabel = getSeverityButtonLabel(restriction.action_type, restriction.duration_input);
                            const nextActionType = getNextModerationActionType(restriction.action_type);
                            const nextDurationInput = getEscalatedDurationInput(restriction.action_type);

                            return (
                                <article key={restriction.id} className="rounded-3xl border border-border/70 bg-card/90 p-5">
                                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-lg font-semibold text-foreground">{restriction.target_display_username || restriction.target_username || restriction.target_name || restriction.user_id}</span>
                                                <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{describeModerationAction(restriction.action_type)}</span>
                                            </div>
                                            <div className="mt-2 text-sm text-muted-foreground">Duration: {formatModerationDurationLabel(restriction.duration_input, restriction.timeout_until)}</div>
                                            <div className="mt-1 text-sm text-muted-foreground">Issued by {restriction.issuer_display_username || restriction.issuer_username || "Unknown moderator"} on {restriction.created_at ? new Date(restriction.created_at).toLocaleString() : "Unknown time"}</div>
                                            {restriction.reason && <div className="mt-2 text-sm text-foreground">{restriction.reason}</div>}
                                            {restriction.admin_notes && <div className="mt-2 text-sm text-muted-foreground">Notes: {restriction.admin_notes}</div>}
                                        </div>
                                        <div className="flex flex-wrap gap-3">
                                            <form action={reverseRestriction}>
                                                <input type="hidden" name="action_id" value={restriction.id} />
                                                <button type="submit" className="soft-button rounded-full px-4 py-2">Reverse</button>
                                            </form>
                                            {restriction.duration_input !== "perm" && restriction.timeout_until ? (
                                                <form action={extendRestriction}>
                                                    <input type="hidden" name="action_id" value={restriction.id} />
                                                    <button type="submit" className="rounded-full border border-amber-500/40 px-4 py-2 text-sm font-semibold text-amber-600 hover:bg-amber-500 hover:text-white">Extend 24h</button>
                                                </form>
                                            ) : null}
                                            {severityLabel ? (
                                                <form action={intensifyRestriction}>
                                                    <input type="hidden" name="action_id" value={restriction.id} />
                                                    <input type="hidden" name="next_action_type" value={nextActionType} />
                                                    <input type="hidden" name="duration_input" value={nextDurationInput} />
                                                    <button type="submit" className="rounded-full border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-500 hover:text-white">{severityLabel}</button>
                                                </form>
                                            ) : null}
                                            <form action={escalateRestrictionToInstance}>
                                                <input type="hidden" name="user_id" value={restriction.user_id || ""} />
                                                <input type="hidden" name="reason" value={`A moderator in q/${quarry.name} escalated ${restriction.target_display_username || restriction.target_username || restriction.target_name || restriction.user_id} for instance review after a ${describeModerationAction(restriction.action_type).toLowerCase()} action.`} />
                                                <button type="submit" className="rounded-full border border-sky-500/40 px-4 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-500 hover:text-white dark:text-sky-300">Escalate to instance admins</button>
                                            </form>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </section>

                    <section className="space-y-4">
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Recent Actions</h2>
                        {actions.length === 0 && <div className="rounded-3xl border border-dashed border-border/80 bg-muted/20 p-6 text-sm font-semibold text-muted-foreground">No moderation actions recorded yet.</div>}
                        {actions.map((action) => (
                            <div key={action.id} className="rounded-3xl border border-border/70 bg-card/90 px-4 py-4">
                                <div className="text-sm font-semibold">{action.action_type?.replace(/_/g, " ") || "action"}</div>
                                <div className="mt-1 text-sm text-muted-foreground">{action.displayUsername || action.username || action.name || "Unknown moderator"} • {action.target_type} • {action.created_at ? new Date(action.created_at).toLocaleString() : "Unknown time"}</div>
                            </div>
                        ))}
                    </section>

                    <section className="space-y-4">
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Restriction History</h2>
                        {historyRestrictions.length === 0 && <div className="rounded-3xl border border-dashed border-border/80 bg-muted/20 p-6 text-sm font-semibold text-muted-foreground">No completed restrictions yet.</div>}
                        {historyRestrictions.map((restriction) => (
                            <article key={restriction.id} className="rounded-3xl border border-border/70 bg-card/90 p-4">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-base font-semibold text-foreground">{restriction.target_display_username || restriction.target_username || restriction.target_name || restriction.user_id}</span>
                                    <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{describeModerationAction(restriction.action_type)}</span>
                                    <span className="rounded-full border border-border/70 bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{restriction.lifted_at ? "reversed" : restriction.status || "history"}</span>
                                </div>
                                <div className="mt-2 text-sm text-muted-foreground">{formatModerationDurationLabel(restriction.duration_input, restriction.timeout_until)} • {restriction.created_at ? new Date(restriction.created_at).toLocaleString() : "Unknown time"}</div>
                                {restriction.reason && <div className="mt-2 text-sm text-foreground">{restriction.reason}</div>}
                            </article>
                        ))}
                    </section>

                    <section className="space-y-4">
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Hidden Content</h2>
                        {queries.map((q) => (
                            <div key={q.id} className="rounded-3xl border border-border/70 bg-card/90 p-4">
                                <div className="flex justify-between items-start mb-4 gap-4">
                                    <div>
                                        <span className="font-display text-xl font-semibold tracking-tight">{q.title}</span>
                                        <div className="mt-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                                            Posted by {q.displayUsername || q.username || q.name} • Hidden on {q.hidden_at ? new Date(q.hidden_at).toLocaleDateString() : ""}
                                        </div>
                                    </div>
                                    <form action={revertHidden}>
                                        <input type="hidden" name="id" value={q.id} />
                                        <input type="hidden" name="target_type" value="query" />
                                        <button type="submit" className="soft-button rounded-full px-4 py-2 whitespace-nowrap">
                                            Revert (Unhide)
                                        </button>
                                    </form>
                                </div>
                                <div className="text-sm text-muted-foreground line-clamp-3">
                                    {q.body}
                                </div>
                            </div>
                        ))}

                        {answers.map((answer) => (
                            <div key={answer.id} className="rounded-3xl border border-border/70 bg-card/90 p-4">
                                <div className="flex justify-between items-start mb-4 gap-4">
                                    <div>
                                        <span className="font-display text-xl font-semibold tracking-tight">Answer in {answer.query_title}</span>
                                        <div className="mt-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                                            Posted by {answer.displayUsername || answer.username || answer.name} • Hidden on {answer.hidden_at ? new Date(answer.hidden_at).toLocaleDateString() : ""}
                                        </div>
                                    </div>
                                    <form action={revertHidden}>
                                        <input type="hidden" name="id" value={answer.id} />
                                        <input type="hidden" name="target_type" value="answer" />
                                        <button type="submit" className="soft-button rounded-full px-4 py-2 whitespace-nowrap">
                                            Revert (Unhide)
                                        </button>
                                    </form>
                                </div>
                                <div className="text-sm text-muted-foreground line-clamp-3">
                                    {answer.body}
                                </div>
                            </div>
                        ))}

                        {queries.length === 0 && answers.length === 0 && (
                            <div className="rounded-[28px] border border-dashed border-border/80 bg-muted/20 p-12 text-center text-sm font-semibold text-muted-foreground">
                                No hidden queries.
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
