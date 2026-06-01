import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { isGlobalAdmin } from "@/lib/admin";
import { MindQuarryConfig } from "@/lib/config";
import { db } from "@/lib/db";
import {
    describeModerationAction,
    escalateModerationAction,
    extendModerationAction,
    formatModerationDurationLabel,
    getEscalatedDurationInput,
    getNextModerationActionType,
    liftModerationAction,
    type ModerationActionType,
} from "@/lib/moderation";
import { isRateLimited } from "@/lib/rateLimit";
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

export default async function AdminHistoryPage({
    searchParams,
}: {
    searchParams?: Promise<{ status?: string }>;
}) {
    const rawHeaders = await headers();
    const session = await auth.api.getSession({ headers: rawHeaders });
    const resolvedSearchParams = searchParams ? await searchParams : {};

    if (!session?.user) {
        redirect("/login");
    }

    if (!(await isGlobalAdmin(session.user.id))) {
        return (
            <div className="page-shell max-w-4xl">
                <section className="soft-panel mt-12 p-6 sm:p-8">
                    <h1 className="font-display text-2xl font-semibold tracking-tight text-red-500">Access Denied</h1>
                    <p className="mt-3 text-sm text-muted-foreground">Only instance administrators can review moderation history.</p>
                </section>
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
            return { tone: "sky", message: "Moderation action intensified." };
        case "invalid":
            return { tone: "red", message: "That moderation action could not be updated." };
        case "protected-target":
            return { tone: "red", message: "Instance admins cannot intensify or extend actions against protected staff targets." };
        default:
            return null;
        }
    })();

    const now = new Date();
    const restrictions = await db.selectFrom("bans_and_timeouts")
        .leftJoin("user as target_user", "target_user.id", "bans_and_timeouts.user_id")
        .leftJoin("user as issuer_user", "issuer_user.id", "bans_and_timeouts.issued_by_id")
        .select([
            "bans_and_timeouts.id",
            "bans_and_timeouts.user_id",
            "bans_and_timeouts.reason",
            "bans_and_timeouts.admin_notes",
            "bans_and_timeouts.action_type",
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
        .where("bans_and_timeouts.quarry_id", "is", null)
        .orderBy("bans_and_timeouts.created_at", "desc")
        .limit(100)
        .execute();

    const activeRestrictions = restrictions.filter((restriction) => restriction.status === "active"
        && !restriction.lifted_at
        && (!restriction.timeout_until || restriction.timeout_until > now));
    const historyRestrictions = restrictions.filter((restriction) => restriction.status !== "active"
        || Boolean(restriction.lifted_at)
        || Boolean(restriction.timeout_until && restriction.timeout_until <= now));

    async function reverseAction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_history_reverse_action", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const actionId = (formData.get("action_id") as string) || "";
        if (!actionId) {
            redirect("/admin/history?status=invalid");
        }

        await liftModerationAction({ actorUserId: session.user.id, actionId });
        revalidatePath("/admin/history");
        revalidatePath("/admin/users");
        redirect("/admin/history?status=lifted");
    }

    async function extendAction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_history_extend_action", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const actionId = (formData.get("action_id") as string) || "";
        const result = await extendModerationAction({
            actorUserId: session.user.id,
            actionId,
            durationInput: "24h",
        });

        if (!result.ok) {
            if (result.error === "protected-target") {
                redirect("/admin/history?status=protected-target");
            }

            redirect("/admin/history?status=invalid");
        }

        revalidatePath("/admin/history");
        revalidatePath("/admin/users");
        redirect("/admin/history?status=extended");
    }

    async function intensifyAction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_history_intensify_action", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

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
                redirect("/admin/history?status=protected-target");
            }

            redirect("/admin/history?status=invalid");
        }

        revalidatePath("/admin/history");
        revalidatePath("/admin/users");
        redirect("/admin/history?status=escalated");
    }

    return (
        <div className="page-shell max-w-6xl space-y-8">
            <section className="soft-panel mt-12 p-6 sm:p-8">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Instance control</p>
                        <h1 className="font-display mt-2 text-3xl font-semibold tracking-tight">Admin history</h1>
                        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">Review active and completed instance-level moderation actions, reverse them, extend them, or increase severity without leaving the history view.</p>
                    </div>
                    <Link href="/admin/users" className="soft-button rounded-full px-4 py-2">Open User Controls</Link>
                </div>
            </section>

            {statusMessage && (
                <section className={statusMessage.tone === "red"
                    ? "rounded-[20px] border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600"
                    : "rounded-[20px] border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm font-semibold text-sky-700 dark:text-sky-300"}>
                    {statusMessage.message}
                </section>
            )}

            <section className="soft-panel p-6 sm:p-8">
                <h2 className="font-display text-2xl font-semibold tracking-tight">Active instance actions</h2>
                <div className="mt-6 space-y-4">
                    {activeRestrictions.length === 0 && <div className="rounded-3xl border border-dashed border-border/80 bg-muted/20 p-6 text-sm font-semibold text-muted-foreground">No active instance moderation actions.</div>}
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
                                        <div className="mt-1 text-sm text-muted-foreground">Issued by {restriction.issuer_display_username || restriction.issuer_username || "Unknown admin"} on {restriction.created_at ? new Date(restriction.created_at).toLocaleString() : "Unknown time"}</div>
                                        {restriction.reason && <div className="mt-2 text-sm text-foreground">{restriction.reason}</div>}
                                        {restriction.admin_notes && <div className="mt-2 text-sm text-muted-foreground">Notes: {restriction.admin_notes}</div>}
                                    </div>
                                    <div className="flex flex-wrap gap-3">
                                        <form action={reverseAction}>
                                            <input type="hidden" name="action_id" value={restriction.id} />
                                            <button type="submit" className="soft-button rounded-full px-4 py-2">Reverse</button>
                                        </form>
                                        {restriction.duration_input !== "perm" && restriction.timeout_until ? (
                                            <form action={extendAction}>
                                                <input type="hidden" name="action_id" value={restriction.id} />
                                                <button type="submit" className="rounded-full border border-amber-500/40 px-4 py-2 text-sm font-semibold text-amber-600 hover:bg-amber-500 hover:text-white">Extend 24h</button>
                                            </form>
                                        ) : null}
                                        {severityLabel ? (
                                            <form action={intensifyAction}>
                                                <input type="hidden" name="action_id" value={restriction.id} />
                                                <input type="hidden" name="next_action_type" value={nextActionType} />
                                                <input type="hidden" name="duration_input" value={nextDurationInput} />
                                                <button type="submit" className="rounded-full border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-500 hover:text-white">{severityLabel}</button>
                                            </form>
                                        ) : null}
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            </section>

            <section className="soft-panel p-6 sm:p-8">
                <h2 className="font-display text-2xl font-semibold tracking-tight">Recent history</h2>
                <div className="mt-6 space-y-4">
                    {historyRestrictions.length === 0 && <div className="rounded-3xl border border-dashed border-border/80 bg-muted/20 p-6 text-sm font-semibold text-muted-foreground">No completed instance moderation actions yet.</div>}
                    {historyRestrictions.map((restriction) => (
                        <article key={restriction.id} className="rounded-3xl border border-border/70 bg-card/90 p-5">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-base font-semibold text-foreground">{restriction.target_display_username || restriction.target_username || restriction.target_name || restriction.user_id}</span>
                                <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{describeModerationAction(restriction.action_type)}</span>
                                <span className="rounded-full border border-border/70 bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{restriction.lifted_at ? "reversed" : restriction.status || "history"}</span>
                            </div>
                            <div className="mt-2 text-sm text-muted-foreground">{formatModerationDurationLabel(restriction.duration_input, restriction.timeout_until)} · {restriction.created_at ? new Date(restriction.created_at).toLocaleString() : "Unknown time"}</div>
                            {restriction.reason && <div className="mt-2 text-sm text-foreground">{restriction.reason}</div>}
                        </article>
                    ))}
                </div>
            </section>
        </div>
    );
}