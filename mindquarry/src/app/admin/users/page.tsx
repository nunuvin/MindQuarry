import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { deleteUserAccount } from "@/lib/accounts";
import { isGlobalAdmin } from "@/lib/admin";
import {
    MODERATION_ACTION_BAN,
    MODERATION_ACTION_REVIEW,
    MODERATION_ACTION_SILENCE,
    MODERATION_DURATION_PRESETS,
    type ModerationActionType,
    applyModerationAction,
    describeModerationAction,
    formatModerationDurationLabel,
    liftModerationAction,
    listPostingPolicies,
    upsertPostingPolicy,
} from "@/lib/moderation";
import { getSiteSettings } from "@/lib/settings";
import { isRateLimited } from "@/lib/rateLimit";
import { generateSecureTemporaryPassword } from "@/lib/passwords";
import { MindQuarryConfig } from "@/lib/config";
import { SecurityRateLimits } from "@/lib/security";
import { AdminPasswordResetPanel, type AdminPasswordResetActionState } from "./AdminPasswordResetPanel";

export default async function AdminUsersPage({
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

    const isAdmin = await isGlobalAdmin(session.user.id);
    if (!isAdmin) {
        return (
            <div className="page-shell max-w-4xl">
                <section className="soft-panel mt-12 p-6 sm:p-8">
                    <h1 className="font-display text-2xl font-semibold tracking-tight text-red-500">Access Denied</h1>
                    <p className="mt-3 text-sm text-muted-foreground">Only instance administrators can manage global admins, moderation policy, or account resets.</p>
                </section>
            </div>
        );
    }

    const [settings, admins, instancePolicies, activeRestrictions] = await Promise.all([
        getSiteSettings(),
        db.selectFrom("global_admins")
            .innerJoin("user", "user.id", "global_admins.user_id")
            .select(["global_admins.user_id", "user.name", "user.displayUsername", "user.username"])
            .execute(),
        listPostingPolicies({}),
        db.selectFrom("bans_and_timeouts")
            .leftJoin("user", "user.id", "bans_and_timeouts.user_id")
            .select([
                "bans_and_timeouts.id",
                "bans_and_timeouts.user_id",
                "bans_and_timeouts.reason",
                "bans_and_timeouts.admin_notes",
                "bans_and_timeouts.action_type",
                "bans_and_timeouts.review_mode",
                "bans_and_timeouts.duration_input",
                "bans_and_timeouts.timeout_until",
                "bans_and_timeouts.created_at",
                "user.name",
                "user.displayUsername",
                "user.username",
            ])
            .where("bans_and_timeouts.quarry_id", "is", null)
            .where("bans_and_timeouts.status", "=", "active")
            .where("bans_and_timeouts.lifted_at", "is", null)
            .where((eb) => eb.or([
                eb("bans_and_timeouts.timeout_until", "is", null),
                eb("bans_and_timeouts.timeout_until", ">", new Date()),
            ]))
            .orderBy("bans_and_timeouts.created_at", "desc")
            .execute(),
    ]);

    const statusMessage = (() => {
        switch (resolvedSearchParams.status) {
        case "policy-saved":
            return { tone: "sky", message: "Instance posting policy saved." };
        case "restriction-saved":
            return { tone: "sky", message: "Moderation action applied." };
        case "restriction-lifted":
            return { tone: "sky", message: "Moderation action lifted." };
        case "user-not-found":
            return { tone: "red", message: "That username was not found." };
        case "missing-username":
            return { tone: "red", message: "Enter a username before submitting." };
        case "invalid-duration":
            return { tone: "red", message: "That moderation duration was not valid." };
        case "protected-target":
            return { tone: "red", message: "Instance admins cannot moderate protected staff targets." };
        default:
            return null;
        }
    })();

    const firstAdmin = settings?.first_admin_user_id ? await db.selectFrom("user").select(["id", "name", "displayUsername", "username"]).where("id", "=", settings.first_admin_user_id).executeTakeFirst() : null;

    async function addAdmin(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_add_global_admin", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const username = formData.get("username") as string;
        if (!username) return;

        const user = await db.selectFrom("user").select("id").where("username", "=", username).executeTakeFirst();
        if (user) {
            await db.insertInto("global_admins").values({
                user_id: user.id,
                granted_by_id: session.user.id
            }).execute().catch(()=>null); // Ignore unique constraint errors
            revalidatePath("/admin/users");
        }
    }

    async function removeAdmin(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_remove_global_admin", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const userId = formData.get("user_id") as string;
        const settings = await getSiteSettings();

        // Prevent removing the first admin
        if (userId === settings?.first_admin_user_id) return;

        await db.deleteFrom("global_admins").where("user_id", "=", userId).execute();
        revalidatePath("/admin/users");
    }

    async function saveInstancePolicy(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_save_instance_policy", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const username = ((formData.get("username") as string) || "").trim();
        const reviewMode = (formData.get("review_mode") as string) || "none";
        const canPostQueries = formData.get("can_post_queries") === "on";
        const canPostAnswers = formData.get("can_post_answers") === "on";

        const targetUser = username
            ? await db.selectFrom("user").select("id").where("username", "=", username).executeTakeFirst()
            : null;

        if (username && !targetUser?.id) {
            redirect("/admin/users?status=user-not-found");
        }

        await upsertPostingPolicy({
            actorUserId: session.user.id,
            userId: targetUser?.id || null,
            reviewMode,
            canPostQueries,
            canPostAnswers,
        });

        revalidatePath("/admin/users");
        redirect("/admin/users?status=policy-saved");
    }

    async function saveInstanceRestriction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_save_instance_restriction", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const username = ((formData.get("username") as string) || "").trim();
        if (!username) {
            redirect("/admin/users?status=missing-username");
        }

        const targetUser = await db.selectFrom("user")
            .select(["id", "username"])
            .where("username", "=", username)
            .executeTakeFirst();

        if (!targetUser?.id) {
            redirect("/admin/users?status=user-not-found");
        }

        const actionType = ((formData.get("action_type") as string) || MODERATION_ACTION_BAN) as ModerationActionType;
        const durationPreset = (formData.get("duration_preset") as string) || "24h";
        const customDuration = ((formData.get("custom_duration") as string) || "").trim();
        const durationInput = durationPreset === "custom" ? customDuration : durationPreset;

        const result = await applyModerationAction({
            actorUserId: session.user.id,
            targetUserId: targetUser.id,
            actionType,
            durationInput,
            reason: ((formData.get("reason") as string) || "").trim(),
            adminNotes: ((formData.get("admin_notes") as string) || "").trim(),
            purgeQueue: formData.get("purge_queue") === "on",
        });

        if (!result.ok) {
            if (result.error === "protected-target") {
                redirect("/admin/users?status=protected-target");
            }

            redirect("/admin/users?status=invalid-duration");
        }

        revalidatePath("/admin/users");
        revalidatePath("/admin/history");
        revalidatePath("/admin/reports");
        redirect("/admin/users?status=restriction-saved");
    }

    async function liftInstanceRestriction(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_lift_instance_restriction", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const actionId = (formData.get("action_id") as string) || "";
        if (!actionId) {
            return;
        }

        await liftModerationAction({
            actorUserId: session.user.id,
            actionId,
        });

        revalidatePath("/admin/users");
        revalidatePath("/admin/history");
        revalidatePath("/admin/reports");
        redirect("/admin/users?status=restriction-lifted");
    }

    async function deleteUser(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) return;
        if (isRateLimited(session.user.id, "admin_delete_user", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) return;

        const username = (formData.get("username") as string) || "";
        if (!username) return;

        const user = await db.selectFrom("user")
            .select(["id", "username"])
            .where("username", "=", username)
            .executeTakeFirst();
        if (!user?.id) return;

        await deleteUserAccount({
            actorUserId: session.user.id,
            targetUserId: user.id,
            allowAdminDelete: true,
            protectedUserIds: settings?.first_admin_user_id ? [settings.first_admin_user_id] : [],
        });

        revalidatePath("/admin/users");
    }

    async function resetUserPassword(
        _previousState: AdminPasswordResetActionState,
        formData: FormData,
    ): Promise<AdminPasswordResetActionState> {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user || !(await isGlobalAdmin(session.user.id))) {
            return { status: "error", message: "Only instance admins can reset passwords." };
        }
        if (isRateLimited(session.user.id, "admin_reset_user_password", SecurityRateLimits.ADMIN_MUTATIONS_PER_MIN, MindQuarryConfig.RATE_LIMIT_WINDOW_MS)) {
            return { status: "error", message: "Password resets are temporarily rate limited. Try again in a moment." };
        }

        const username = ((formData.get("username") as string) || "").trim();
        const rawLength = Number(formData.get("password_length"));
        const passwordLength = Number.isFinite(rawLength) ? rawLength : 16;
        if (!username) {
            return { status: "error", message: "Username is required." };
        }

        const targetUser = await db.selectFrom("user")
            .select(["id", "username"])
            .where("username", "=", username)
            .executeTakeFirst();

        if (!targetUser?.id) {
            return { status: "error", message: "That user was not found." };
        }

        const temporaryPassword = generateSecureTemporaryPassword(passwordLength);

        try {
            await auth.api.setUserPassword({
                body: {
                    userId: targetUser.id,
                    newPassword: temporaryPassword,
                },
                headers: rawHeaders,
            });

            await db.insertInto("profiles")
                .values({ user_id: targetUser.id })
                .onConflict((oc) => oc.column("user_id").doNothing())
                .execute();

            await db.updateTable("profiles")
                .set({
                    force_password_reset: true,
                    updated_at: new Date(),
                })
                .where("user_id", "=", targetUser.id)
                .execute();

            revalidatePath("/admin/users");
            return {
                status: "success",
                message: "Temporary password generated. Share it securely with the user.",
                temporaryPassword,
                targetUsername: targetUser.username || username,
            };
        } catch (error) {
            return {
                status: "error",
                message: error instanceof Error && error.message ? error.message : "Unable to reset that password.",
            };
        }
    }

    return (
        <div className="page-shell max-w-6xl space-y-8">
            <section className="soft-panel mt-12 p-6 sm:p-8">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Instance control</p>
                        <h1 className="font-display mt-2 text-3xl font-semibold tracking-tight">Global admin management</h1>
                        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">Promote trusted operators, tune instance-wide posting policy, and handle account recovery or removal from one place.</p>
                    </div>
                    <div className="rounded-[20px] border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm font-medium text-sky-700 dark:text-sky-300">
                        {admins.length} active admin{admins.length === 1 ? '' : 's'}
                    </div>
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
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Add a new admin</h2>
                        <p className="mt-2 text-sm text-muted-foreground">Promotions take effect immediately once the username resolves to an existing account.</p>
                    </div>
                    <form action={addAdmin} className="flex w-full flex-col gap-3 sm:flex-row lg:max-w-xl">
                        <input name="username" required placeholder="Exact username" className="h-11 flex-1 rounded-full border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10" />
                        <button type="submit" className="inline-flex h-11 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500 px-5 text-sm font-semibold text-white transition hover:bg-sky-600 cursor-pointer">
                            Add Admin
                        </button>
                    </form>
                </div>
            </section>

            <section className="soft-panel p-6 sm:p-8">
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Current admins</h2>
                        <p className="mt-2 text-sm text-muted-foreground">The founder account remains protected, while other global admins can be rotated as needed.</p>
                    </div>
                </div>

                <div className="mt-6 space-y-4">
                    {firstAdmin && (
                        <article className="rounded-3xl border border-sky-500/35 bg-sky-500/10 p-5">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-lg font-semibold text-foreground">{firstAdmin.displayUsername || firstAdmin.username || firstAdmin.name}</span>
                                        <span className="rounded-full border border-sky-500/40 bg-background/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-300">Founder</span>
                                    </div>
                                    <p className="mt-2 text-sm text-muted-foreground">This account is pinned as the bootstrap admin in site settings and cannot be removed from here.</p>
                                </div>
                                <div className="rounded-full border border-border/70 bg-card px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Protected</div>
                            </div>
                        </article>
                    )}

                    {admins.map(a => (
                        <article key={a.user_id} className="rounded-3xl border border-border/70 bg-card/70 p-5 shadow-sm">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-lg font-semibold text-foreground">{a.displayUsername || a.username || a.name}</span>
                                        <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Admin</span>
                                    </div>
                                    <p className="mt-2 text-sm text-muted-foreground">@{a.username || a.user_id}</p>
                                </div>
                                <form action={removeAdmin}>
                                    <input type="hidden" name="user_id" value={a.user_id} />
                                    <button type="submit" className="inline-flex h-10 items-center justify-center rounded-full border border-red-500/40 px-4 text-sm font-semibold text-red-600 transition hover:bg-red-500 hover:text-white cursor-pointer">
                                        Remove
                                    </button>
                                </form>
                            </div>
                        </article>
                    ))}
                </div>
            </section>

            <div className="grid gap-8 xl:grid-cols-[1.15fr_0.85fr]">
                <section className="soft-panel p-6 sm:p-8 xl:col-span-2">
                    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                        <div>
                            <h2 className="font-display text-2xl font-semibold tracking-tight">Instance moderation actions</h2>
                            <p className="mt-2 text-sm text-muted-foreground">Apply timed or permanent silence, ban, or review-required posting to any account. Use purge together with bans to hide everything that is still sitting in open moderation queues.</p>

                            <form action={saveInstanceRestriction} className="mt-6 space-y-4">
                                <input name="username" placeholder="Exact username" className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10" />
                                <select name="action_type" defaultValue={MODERATION_ACTION_BAN} className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10">
                                    <option value={MODERATION_ACTION_BAN}>Ban user</option>
                                    <option value={MODERATION_ACTION_SILENCE}>Silence user</option>
                                    <option value={MODERATION_ACTION_REVIEW}>Force review for new posts</option>
                                </select>
                                <div className="grid gap-4 md:grid-cols-2">
                                    <select name="duration_preset" defaultValue="24h" className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10">
                                        {MODERATION_DURATION_PRESETS.map((preset) => (
                                            <option key={preset.value} value={preset.value}>{preset.label}</option>
                                        ))}
                                        <option value="custom">Custom duration</option>
                                    </select>
                                    <input name="custom_duration" placeholder="Custom: 45m, 3h, 2w, 6mo, 1y" className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10" />
                                </div>
                                <input name="reason" placeholder="Reason shown to admins and used for global bans" className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10" />
                                <textarea name="admin_notes" rows={3} placeholder="Internal notes" className="w-full rounded-[20px] border border-border/70 bg-card px-4 py-3 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10" />
                                <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/20 px-4 py-3 text-sm font-medium text-foreground">
                                    <input type="checkbox" name="purge_queue" className="h-4 w-4 rounded border-border" />
                                    Ban and purge any still-open moderation queue items by this user
                                </label>
                                <button type="submit" className="inline-flex h-11 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500 px-5 text-sm font-semibold text-white transition hover:bg-sky-600 cursor-pointer">
                                    Apply Action
                                </button>
                            </form>
                        </div>

                        <div>
                            <h2 className="font-display text-2xl font-semibold tracking-tight">Active instance restrictions</h2>
                            <p className="mt-2 text-sm text-muted-foreground">Undo or unban individual actions here. Permanent actions stay active until you lift them.</p>
                            <div className="mt-6 space-y-3 text-sm">
                                {activeRestrictions.length === 0 && (
                                    <article className="rounded-[20px] border border-dashed border-border/80 bg-card/50 px-4 py-5 text-muted-foreground">
                                        No active instance restrictions.
                                    </article>
                                )}
                                {activeRestrictions.map((restriction) => (
                                    <article key={restriction.id} className="rounded-[20px] border border-border/70 bg-card/70 px-4 py-4">
                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-base font-semibold text-foreground">{restriction.displayUsername || restriction.username || restriction.name || restriction.user_id}</span>
                                                    <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{describeModerationAction(restriction.action_type)}</span>
                                                </div>
                                                <div className="mt-2 text-muted-foreground">Duration: {formatModerationDurationLabel(restriction.duration_input, restriction.timeout_until)}</div>
                                                {restriction.reason && <div className="mt-1 text-muted-foreground">Reason: {restriction.reason}</div>}
                                                {restriction.admin_notes && <div className="mt-1 text-muted-foreground">Notes: {restriction.admin_notes}</div>}
                                            </div>
                                            <form action={liftInstanceRestriction}>
                                                <input type="hidden" name="action_id" value={restriction.id} />
                                                <button type="submit" className="inline-flex h-10 items-center justify-center rounded-full border border-red-500/40 px-4 text-sm font-semibold text-red-600 transition hover:bg-red-500 hover:text-white cursor-pointer">
                                                    {restriction.action_type === MODERATION_ACTION_BAN ? "Unban" : "Undo"}
                                                </button>
                                            </form>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                <section className="soft-panel p-6 sm:p-8">
                    <div className="flex flex-col gap-2">
                        <h2 className="font-display text-2xl font-semibold tracking-tight">Instance posting policy</h2>
                        <p className="text-sm text-muted-foreground">Set a default moderation posture or target a specific user with a stricter review mode.</p>
                    </div>

                    <form action={saveInstancePolicy} className="mt-6 space-y-4">
                        <input name="username" placeholder="Exact username or leave blank for default" className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10" />
                        <select name="review_mode" defaultValue="none" className="h-11 w-full rounded-2xl border border-border/70 bg-card px-4 text-sm outline-none transition focus:border-sky-400/70 focus:ring-4 focus:ring-sky-500/10">
                            <option value="none">No review</option>
                            <option value="query">Review queries only</option>
                            <option value="query_and_answer">Review queries and answers</option>
                        </select>
                        <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/20 px-4 py-3 text-sm font-medium text-foreground"><input type="checkbox" name="can_post_queries" defaultChecked className="h-4 w-4 rounded border-border" /> Allow queries</label>
                        <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/20 px-4 py-3 text-sm font-medium text-foreground"><input type="checkbox" name="can_post_answers" defaultChecked className="h-4 w-4 rounded border-border" /> Allow answers</label>
                        <button type="submit" className="inline-flex h-11 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500 px-5 text-sm font-semibold text-white transition hover:bg-sky-600 cursor-pointer">
                            Save Policy
                        </button>
                    </form>

                    <div className="mt-6 space-y-3 text-sm">
                        {instancePolicies.map((policy) => (
                            <article key={policy.id} className="rounded-[20px] border border-border/70 bg-card/70 px-4 py-3">
                                <div className="font-semibold text-foreground">{policy.username || policy.displayUsername || policy.name || "Instance default"}</div>
                                <div className="mt-1 text-muted-foreground">Review: {policy.review_mode || "none"} · Queries: {policy.can_post_queries ? "allowed" : "blocked"} · Answers: {policy.can_post_answers ? "allowed" : "blocked"}</div>
                            </article>
                        ))}
                    </div>
                </section>

                <AdminPasswordResetPanel action={resetUserPassword} />

                <section className="soft-panel border-red-500/30 bg-red-500/5 p-6 sm:p-8 lg:col-start-2">
                    <h2 className="font-display text-2xl font-semibold tracking-tight text-red-600">Delete user</h2>
                    <p className="mt-2 text-sm text-muted-foreground">Use this only when an account must be removed entirely. Auth credentials and profile data are deleted, but authored content is preserved under the deleted-user placeholder.</p>
                    <form action={deleteUser} className="space-y-4">
                        <input name="username" required placeholder="Exact username to delete" className="h-11 w-full rounded-2xl border border-red-500/50 bg-card px-4 text-sm outline-none transition focus:ring-4 focus:ring-red-500/10" />
                        <button type="submit" className="inline-flex h-11 items-center justify-center rounded-full border border-red-500/50 px-5 text-sm font-semibold text-red-600 transition hover:bg-red-500 hover:text-white cursor-pointer">
                            Delete User Account
                        </button>
                    </form>
                </section>
            </div>
        </div>
    );
}
