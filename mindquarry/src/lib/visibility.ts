import { sql } from "kysely";

import { db } from "./db";

type QuarryVisibility = "public" | "authenticated" | "members";
type ProfileVisibility = "public" | "authenticated" | "private";

export function getQuarryVisibility(quarry: { visibility?: string | null; is_invite_only?: boolean | null }) {
    if (quarry.visibility === "authenticated" || quarry.visibility === "members") {
        return quarry.visibility;
    }

    if (quarry.is_invite_only) {
        return "members" satisfies QuarryVisibility;
    }

    return "public" satisfies QuarryVisibility;
}

function buildQuarryVisibilityExpression() {
    return sql<string>`coalesce(${sql.ref("quarries.visibility")}, case when coalesce(${sql.ref("quarries.is_invite_only")}, false) then 'members' else 'public' end)`;
}

function buildInstanceBanExpression(viewerId?: string | null) {
    if (!viewerId) {
        return sql<boolean>`false`;
    }

    return sql<boolean>`exists (
        select 1 from mqauth."user" banned_user
        where banned_user.id = ${viewerId}
          and coalesce(banned_user."banned", false) = true
          and (banned_user."banExpires" is null or banned_user."banExpires" > now())
    )`;
}

function buildActiveQuarryBanExpression(viewerId?: string | null) {
    if (!viewerId) {
        return sql<boolean>`false`;
    }

    return sql<boolean>`exists (
        select 1 from mq_public.bans_and_timeouts restriction
        where restriction.user_id = ${viewerId}
          and (restriction.quarry_id is null or restriction.quarry_id = ${sql.ref("quarries.id")})
          and restriction.action_type = 'ban'
          and restriction.status = 'active'
          and restriction.lifted_at is null
          and (restriction.timeout_until is null or restriction.timeout_until > now())
    )`;
}

function buildQuarryMembershipExpression(viewerId?: string | null) {
    if (!viewerId) {
        return sql<boolean>`false`;
    }

    return sql<boolean>`exists (
        select 1 from mq_public.quarry_members qm
        where qm.quarry_id = ${sql.ref("quarries.id")}
          and qm.user_id = ${viewerId}
    )`;
}

export function buildQuarryAccessCondition(viewerId?: string | null, viewerIsGlobalAdmin = false) {
    if (viewerIsGlobalAdmin) {
        return sql<boolean>`true`;
    }

    const visibility = buildQuarryVisibilityExpression();
    const isInstanceBanned = buildInstanceBanExpression(viewerId);
    const hasActiveQuarryBan = buildActiveQuarryBanExpression(viewerId);

    if (!viewerId) {
        return sql<boolean>`${visibility} = 'public'`;
    }

    const isMember = buildQuarryMembershipExpression(viewerId);

    return sql<boolean>`not ${isInstanceBanned}
        and not ${hasActiveQuarryBan}
        and (
            ${visibility} = 'public'
        or ${visibility} = 'authenticated'
        or (
            ${visibility} = 'members'
            and ${isMember}
        ))`;
}

export async function canViewQuarry(
    quarry: { id: string; visibility?: string | null; is_invite_only?: boolean | null },
    viewerId?: string,
    viewerIsGlobalAdmin = false,
) {
    const visibility = getQuarryVisibility(quarry);

    if (viewerIsGlobalAdmin) {
        return { allowed: true, visibility, isMember: false };
    }

    if (visibility === "public") {
        return { allowed: true, visibility, isMember: false };
    }

    if (visibility === "authenticated") {
        if (!viewerId) {
            return { allowed: false, visibility, isMember: false };
        }

        const viewer = await db.selectFrom("user")
            .select(["banned", "banExpires"])
            .where("id", "=", viewerId)
            .executeTakeFirst();
        if (viewer?.banned && (!viewer.banExpires || viewer.banExpires > new Date())) {
            return { allowed: false, visibility, isMember: false };
        }

        const activeBan = await db.selectFrom("bans_and_timeouts")
            .select("id")
            .where("user_id", "=", viewerId)
            .where((eb) => eb.or([
                eb("quarry_id", "is", null),
                eb("quarry_id", "=", quarry.id),
            ]))
            .where("action_type", "=", "ban")
            .where("status", "=", "active")
            .where("lifted_at", "is", null)
            .where((eb) => eb.or([
                eb("timeout_until", "is", null),
                eb("timeout_until", ">", new Date()),
            ]))
            .executeTakeFirst();

        if (activeBan) {
            return { allowed: false, visibility, isMember: false };
        }

        return { allowed: Boolean(viewerId), visibility, isMember: false };
    }

    if (!viewerId) {
        return { allowed: false, visibility, isMember: false };
    }

    const [viewer, activeBan] = await Promise.all([
        db.selectFrom("user")
            .select(["banned", "banExpires"])
            .where("id", "=", viewerId)
            .executeTakeFirst(),
        db.selectFrom("bans_and_timeouts")
            .select("id")
            .where("user_id", "=", viewerId)
            .where((eb) => eb.or([
                eb("quarry_id", "is", null),
                eb("quarry_id", "=", quarry.id),
            ]))
            .where("action_type", "=", "ban")
            .where("status", "=", "active")
            .where("lifted_at", "is", null)
            .where((eb) => eb.or([
                eb("timeout_until", "is", null),
                eb("timeout_until", ">", new Date()),
            ]))
            .executeTakeFirst(),
    ]);

    if (viewer?.banned && (!viewer.banExpires || viewer.banExpires > new Date())) {
        return { allowed: false, visibility, isMember: false };
    }

    if (activeBan) {
        return { allowed: false, visibility, isMember: false };
    }

    const membership = await db.selectFrom("quarry_members")
        .select("user_id")
        .where("quarry_id", "=", quarry.id)
        .where("user_id", "=", viewerId)
        .executeTakeFirst();

    return { allowed: Boolean(membership), visibility, isMember: Boolean(membership) };
}

export function getProfileVisibility(profile: { profile_visibility?: string | null } | null | undefined) {
    if (profile?.profile_visibility === "authenticated" || profile?.profile_visibility === "private") {
        return profile.profile_visibility;
    }

    return "public" satisfies ProfileVisibility;
}

export function canViewProfile(
    profileOwnerId: string,
    profileVisibility: string | null | undefined,
    viewerId?: string,
    viewerIsGlobalAdmin = false,
) {
    if (viewerId && viewerId === profileOwnerId) {
        return true;
    }

    if (viewerIsGlobalAdmin) {
        return true;
    }

    if (profileVisibility === "authenticated") {
        return Boolean(viewerId);
    }

    if (profileVisibility === "private") {
        return false;
    }

    return true;
}