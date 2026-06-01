import { db } from "@/lib/db";
import Link from "next/link";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { sql } from "kysely";
import { VoteControls } from "@/components/vote-controls";
import HomeInfoRail from "./HomeInfoRail";
import { MindQuarryConfig } from "@/lib/config";
import { getRichTextPreview } from "@/lib/utils";
import { applyQueryVote } from "@/lib/votes";
import { revalidatePath } from "next/cache";
import { isGlobalAdmin } from "@/lib/admin";
import { buildQuarryAccessCondition } from "@/lib/visibility";
import { getDiscoveryAccessDecoration, resolveQueryDiscoveryAccessLevel } from "@/lib/discoveryAccess";

export default async function Home({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
    const rawHeaders = await headers();
    const session = await auth.api.getSession({ headers: rawHeaders });
    const viewerIsGlobalAdmin = session?.user?.id ? await isGlobalAdmin(session.user.id) : false;
    const resolvedParams = await searchParams;
    const sort = resolvedParams.sort === "top" ? "top" : "new";
    const feedFollowingLimit = MindQuarryConfig.FORUM.FEED_FOLLOWING_LIMIT;
    const feedQueryLimit = MindQuarryConfig.FORUM.FEED_QUERY_LIMIT;
    const minScoreVisibility = MindQuarryConfig.FORUM.MIN_SCORE_VISIBILITY;
    const quarryAccessCondition = buildQuarryAccessCondition(session?.user?.id, viewerIsGlobalAdmin);
    const viewerMembershipExpression = sql<boolean>`exists (
        select 1 from mq_public.quarry_members qm
        where qm.quarry_id = ${sql.ref("quarries.id")}
          and qm.user_id = ${session?.user?.id || null}
    )`;
    const viewerQuarryRoleExpression = sql<string | null>`(
        select qm.role
        from mq_public.quarry_members qm
        where qm.quarry_id = ${sql.ref("quarries.id")}
          and qm.user_id = ${session?.user?.id || null}
        limit 1
    )`;
    const feedQueryVisibilityCondition = viewerIsGlobalAdmin
        ? sql<boolean>`true`
        : session?.user?.id
            ? sql<boolean>`(
                (${sql.ref("queries.is_hidden")} = false and ${sql.ref("queries.validation_status")} = 'approved')
                or ${viewerQuarryRoleExpression} in ('admin', 'moderator')
            )`
            : sql<boolean>`${sql.ref("queries.is_hidden")} = false and ${sql.ref("queries.validation_status")} = 'approved'`;

    async function voteQuery(formData: FormData) {
        "use server";
        const rawHeaders = await headers();
        const session = await auth.api.getSession({ headers: rawHeaders });
        if (!session?.user) return;

        const queryId = formData.get("query_id") as string;
        const value = parseInt(formData.get("value") as string);

        if (!queryId || (value !== 1 && value !== -1)) return;

        await applyQueryVote(queryId, session.user.id, value);
        revalidatePath("/");
    }

    let followFeedQuery = null;
    if (session?.user) {
        followFeedQuery = db.selectFrom("queries")
            .leftJoin("user", "user.id", "queries.user_id")
            .leftJoin("quarries", "quarries.id", "queries.quarry_id")
            .leftJoin("query_views", "query_views.query_id", "queries.id")
            .innerJoin("follows", "follows.following_id", "queries.user_id")
            .select((eb) => [
                "queries.id", "queries.title", "queries.body", "queries.score",
                "queries.accepted_answer_id", "queries.created_at", "queries.is_hidden", "queries.validation_status", "user.name", "user.displayUsername", "user.username",
                "quarries.name as quarry_name",
                "quarries.visibility as quarry_visibility",
                viewerMembershipExpression.as("viewer_is_member"),
                viewerQuarryRoleExpression.as("viewer_quarry_role"),
                eb.fn.coalesce("query_views.views", sql<number>`0`).as("views")
            ])
            .where("follows.follower_id", "=", session.user.id)
            .where(feedQueryVisibilityCondition)
            .where(quarryAccessCondition)
            .orderBy("queries.created_at", "desc")
            .limit(feedFollowingLimit);
    }

    let queriesQuery = db.selectFrom("queries")
        .leftJoin("user", "user.id", "queries.user_id")
        .leftJoin("quarries", "quarries.id", "queries.quarry_id")
        .leftJoin("query_views", "query_views.query_id", "queries.id")
        .select((eb) => [
            "queries.id", "queries.title", "queries.body", "queries.score",
            "queries.accepted_answer_id", "queries.created_at", "queries.is_hidden", "queries.validation_status", "user.name", "user.displayUsername", "user.username",
            "quarries.name as quarry_name",
            "quarries.visibility as quarry_visibility",
            viewerMembershipExpression.as("viewer_is_member"),
            viewerQuarryRoleExpression.as("viewer_quarry_role"),
            eb.fn.coalesce("query_views.views", sql<number>`0`).as("views")
        ])
        .where(feedQueryVisibilityCondition)
        .where(quarryAccessCondition);

    if (sort === "top") {
        queriesQuery = queriesQuery.orderBy("queries.score", "desc").orderBy("queries.created_at", "desc");
    } else {
        queriesQuery = queriesQuery.orderBy("queries.created_at", "desc");
    }

    // Parallelize both feed queries to save connection time and latency
    const [followFeed, queries] = await Promise.all([
        followFeedQuery ? followFeedQuery.execute() : Promise.resolve([]),
        queriesQuery.limit(feedQueryLimit).execute()
    ]);

    const decoratedFollowFeed = followFeed.map((query) => {
        const accessLevel = resolveQueryDiscoveryAccessLevel({
            visibility: query.quarry_visibility,
            viewerIsMember: Boolean(query.viewer_is_member),
            viewerQuarryRole: query.viewer_quarry_role,
            isHidden: query.is_hidden,
            validationStatus: query.validation_status,
            viewerIsGlobalAdmin,
        }) || "public";

        return {
            ...query,
            accessLevel,
            decoration: getDiscoveryAccessDecoration(accessLevel),
        };
    });

    const decoratedQueries = queries.map((query) => {
        const accessLevel = resolveQueryDiscoveryAccessLevel({
            visibility: query.quarry_visibility,
            viewerIsMember: Boolean(query.viewer_is_member),
            viewerQuarryRole: query.viewer_quarry_role,
            isHidden: query.is_hidden,
            validationStatus: query.validation_status,
            viewerIsGlobalAdmin,
        }) || "public";

        return {
            ...query,
            accessLevel,
            decoration: getDiscoveryAccessDecoration(accessLevel),
        };
    });

    return (
        <div className="page-shell grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="space-y-6">
                {decoratedFollowFeed.length > 0 && (
                    <section className="soft-panel p-6">
                        <div className="mb-4 flex items-center justify-between gap-4 border-b border-border/70 pb-3">
                            <div>
                                <p className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-sky-600 dark:text-sky-400">Following</p>
                                <h2 className="font-display mt-2 text-2xl font-semibold tracking-tight">From Your Network</h2>
                            </div>
                            <p className="max-w-xs text-sm text-muted-foreground">Recent questions from people you already follow, without leaving the main feed.</p>
                        </div>
                        <div className="flex snap-x gap-4 overflow-x-auto pb-2">
                            {decoratedFollowFeed.map((query) => (
                                <Link href={`/q/${query.quarry_name}/query/${query.id}`} key={query.id} data-access-level={query.accessLevel} className={`soft-card snap-start w-72.5 shrink-0 p-5 ${query.decoration.card}`} title={query.decoration.label}>
                                    <div className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-600 dark:text-sky-400">q/{query.quarry_name}</div>
                                    <div className="mt-3 flex items-start justify-between gap-3">
                                        <h3 className="text-lg font-semibold leading-tight text-balance">{query.title}</h3>
                                        <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] ${query.decoration.badgeClassName}`}>{query.decoration.badge}</span>
                                    </div>
                                    {getRichTextPreview(query.body || "", 120) && <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">{getRichTextPreview(query.body || "", 120)}</p>}
                                    <div className="mt-4 text-xs font-semibold text-muted-foreground">By {query.displayUsername || query.username || query.name}</div>
                                </Link>
                            ))}
                        </div>
                    </section>
                )}

                <section className="soft-panel p-6">
                    <div className="border-b border-border/70 pb-4">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="inline-flex items-center rounded-full border border-sky-500/25 bg-sky-500/8 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-sky-600 dark:text-sky-400">Discovery</div>
                            <div className="flex gap-2">
                                <Link href="/?sort=new" className={sort === "new" ? "soft-button-primary" : "soft-button"}>New</Link>
                                <Link href="/?sort=top" className={sort === "top" ? "soft-button-primary" : "soft-button"}>Top</Link>
                            </div>
                        </div>
                        <div className="mt-4">
                            <h1 className="font-display mt-2 text-4xl font-semibold tracking-tight">Main Feed</h1>
                            <p className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">Browse new questions, follow score shifts, and scan previews without the heavier brutalist framing from the earlier pass.</p>
                        </div>
                    </div>

                    <div className="mt-6 space-y-4">
                        {decoratedQueries.map((query) => (
                            <article key={query.id} data-access-level={query.accessLevel} title={query.decoration.label} className={`soft-card relative flex gap-4 p-5 ${query.decoration.card}`}>
                                {query.score !== null && query.score <= minScoreVisibility && (
                                    <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[20px] bg-muted/92 backdrop-blur-sm font-semibold text-red-600">
                                        Hidden due to low score.
                                    </div>
                                )}
                                <div className="rounded-[18px] border border-border/70 bg-muted/30 p-3">
                                    <VoteControls score={query.score} action={voteQuery} fields={{ query_id: query.id }} compact />
                                    <span className="mt-1 block text-center text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Votes</span>
                                    {query.accepted_answer_id && (
                                        <div className="mt-2 rounded-full border border-green-500/40 bg-green-500/10 px-2 py-1 text-center text-xs font-semibold text-green-600">
                                            Accepted
                                        </div>
                                    )}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-600 dark:text-sky-400">
                                            <Link href={`/q/${query.quarry_name}`}>q/{query.quarry_name}</Link>
                                        </div>
                                        <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] ${query.decoration.badgeClassName}`}>{query.decoration.badge}</span>
                                    </div>
                                    <Link href={`/q/${query.quarry_name}/query/${query.id}`} className="mt-2 block text-xl font-semibold leading-tight text-balance hover:text-sky-600">
                                        {query.title}
                                    </Link>
                                    {getRichTextPreview(query.body || "") && (
                                        <p className="mt-3 line-clamp-3 wrap-break-word text-sm leading-7 text-muted-foreground">
                                            {getRichTextPreview(query.body || "")}
                                        </p>
                                    )}
                                    <div className="mt-4 flex flex-col gap-2 border-t border-border/70 pt-3 text-xs font-semibold text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                                        <span>{query.views} views</span>
                                        <span>Asked by {query.displayUsername || query.username || query.name} on {query.created_at ? new Date(query.created_at).toLocaleDateString() : ''}</span>
                                    </div>
                                </div>
                            </article>
                        ))}

                        {decoratedQueries.length === 0 && (
                            <div className="rounded-[20px] border border-dashed border-border/80 bg-card/50 p-12 text-center text-muted-foreground">
                                The feed is empty.
                            </div>
                        )}
                    </div>
                </section>
            </div>

            <HomeInfoRail showInstanceAdminLink={viewerIsGlobalAdmin} />
        </div>
    );
}
