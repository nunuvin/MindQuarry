import { db } from "@/lib/db";
import { getSiteSettings } from "@/lib/settings";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getDiscoveryAccessDecoration, resolveQuarryDiscoveryAccessLevel } from "@/lib/discoveryAccess";
import { isGlobalAdmin } from "@/lib/admin";
import { buildQuarryAccessCondition, getQuarryVisibility } from "@/lib/visibility";

export default async function QuarriesIndex() {
    const rawHeaders = await headers();
    const session = await auth.api.getSession({ headers: rawHeaders });
    const settings = await getSiteSettings();
    const viewerIsGlobalAdmin = session?.user?.id ? await isGlobalAdmin(session.user.id) : false;
    const [quarries, memberships] = await Promise.all([
        db.selectFrom("quarries")
            .selectAll()
            .where(buildQuarryAccessCondition(session?.user?.id, viewerIsGlobalAdmin))
            .orderBy("created_at", "desc")
            .execute(),
        session?.user
            ? db.selectFrom("quarry_members").select(["quarry_id", "role"]).where("user_id", "=", session.user.id).execute()
            : Promise.resolve([]),
    ]);

    const membershipsByQuarryId = new Map(memberships.map((membership) => [membership.quarry_id, membership.role]));
    const visibleQuarries = quarries.map((quarry) => {
        const viewerQuarryRole = membershipsByQuarryId.get(quarry.id) || null;
        const accessLevel = resolveQuarryDiscoveryAccessLevel({
            visibility: getQuarryVisibility(quarry),
            viewerIsMember: membershipsByQuarryId.has(quarry.id),
            viewerQuarryRole,
            viewerIsGlobalAdmin,
        });

        return {
            ...quarry,
            accessLevel,
            decoration: getDiscoveryAccessDecoration(accessLevel),
        };
    });

    return (
        <div className="page-shell">
            <section className="soft-panel p-6 sm:p-8">
                <div className="flex flex-col gap-4 border-b border-border/70 pb-5 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-sky-600 dark:text-sky-400">Quarries</p>
                        <h1 className="font-display mt-2 text-4xl font-semibold tracking-tight">Quarries</h1>
                        <p className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">Browse every quarry you can access, including signed-in, member, staff, and instance-admin visibility.</p>
                    </div>
                    {!settings?.simplified_mode_enabled && (
                        <Link href="/q/new" className="soft-button-primary justify-center px-5 py-3">
                            Create Quarry
                        </Link>
                    )}
                </div>

                {visibleQuarries.length > 0 && (
                    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        <span className="inline-flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${getDiscoveryAccessDecoration("public").swatchClassName}`} /> Internet</span>
                        <span className="inline-flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${getDiscoveryAccessDecoration("authenticated").swatchClassName}`} /> Signed-in</span>
                        <span className="inline-flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${getDiscoveryAccessDecoration("members").swatchClassName}`} /> Quarry member</span>
                        <span className="inline-flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${getDiscoveryAccessDecoration("staff").swatchClassName}`} /> Quarry staff</span>
                        <span className="inline-flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${getDiscoveryAccessDecoration("admin").swatchClassName}`} /> Instance admin</span>
                    </div>
                )}

                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {visibleQuarries.map(quarry => (
                        <Link href={`/q/${quarry.name}`} key={quarry.id} data-access-level={quarry.accessLevel} title={quarry.decoration.label} className={`soft-card block p-6 ${quarry.decoration.card}`}>
                            <div className="flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-sky-600 dark:text-sky-400">
                                <span>Quarry</span>
                                <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] ${quarry.decoration.badgeClassName}`}>
                                    {quarry.decoration.badge}
                                </span>
                            </div>
                            <h2 className="mt-3 text-2xl font-semibold tracking-tight">q/{quarry.name}</h2>
                            <p className="mt-3 line-clamp-3 text-sm leading-7 text-muted-foreground">{quarry.description || "No description provided."}</p>
                        </Link>
                    ))}

                    {visibleQuarries.length === 0 && (
                        <div className="col-span-full rounded-[20px] border border-dashed border-border/80 bg-card/50 p-12 text-center text-muted-foreground">
                            <p className="text-lg font-semibold">No quarries are visible yet.</p>
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
