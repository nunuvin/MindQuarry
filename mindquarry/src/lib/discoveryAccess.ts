export type DiscoveryAccessLevel = "public" | "authenticated" | "members" | "staff" | "admin";

export type DiscoveryAccessDecoration = {
    card: string;
    label: string;
    badge: string;
    badgeClassName: string;
    swatchClassName: string;
};

const DISCOVERY_ACCESS_DECORATIONS: Record<DiscoveryAccessLevel, DiscoveryAccessDecoration> = {
    public: {
        card: "border-zinc-300/80 bg-zinc-500/[0.03] shadow-[inset_0_0_0_1px_rgba(212,212,216,0.2)]",
        label: "Visible to everyone on the internet",
        badge: "Public",
        badgeClassName: "border-zinc-300/80 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300",
        swatchClassName: "bg-zinc-300",
    },
    authenticated: {
        card: "border-zinc-600/80 bg-zinc-600/[0.06] shadow-[inset_0_0_0_1px_rgba(82,82,91,0.32)]",
        label: "Visible to signed-in users",
        badge: "Signed-in",
        badgeClassName: "border-zinc-600/70 bg-zinc-600/14 text-zinc-700 dark:text-zinc-200",
        swatchClassName: "bg-zinc-600",
    },
    members: {
        card: "border-sky-500/80 bg-sky-500/[0.055] shadow-[inset_0_0_0_1px_rgba(14,165,233,0.34),0_10px_26px_-20px_rgba(14,165,233,0.85)]",
        label: "Visible because you are a quarry member",
        badge: "Member",
        badgeClassName: "border-sky-500/70 bg-sky-500/12 text-sky-700 dark:text-sky-300",
        swatchClassName: "bg-sky-500",
    },
    staff: {
        card: "border-amber-500/80 bg-amber-500/[0.055] shadow-[inset_0_0_0_1px_rgba(245,158,11,0.36),0_10px_26px_-20px_rgba(245,158,11,0.82)]",
        label: "Visible because you are quarry staff",
        badge: "Quarry Staff",
        badgeClassName: "border-amber-500/70 bg-amber-500/12 text-amber-700 dark:text-amber-300",
        swatchClassName: "bg-amber-500",
    },
    admin: {
        card: "border-red-500/80 bg-red-500/[0.05] shadow-[inset_0_0_0_1px_rgba(239,68,68,0.4),0_10px_26px_-20px_rgba(239,68,68,0.9)]",
        label: "Visible because you are an instance admin",
        badge: "Instance Admin",
        badgeClassName: "border-red-500/70 bg-red-500/12 text-red-700 dark:text-red-300",
        swatchClassName: "bg-red-500",
    },
};

export function getDiscoveryAccessDecoration(accessLevel: DiscoveryAccessLevel) {
    return DISCOVERY_ACCESS_DECORATIONS[accessLevel];
}

export function resolveQuarryDiscoveryAccessLevel(options: {
    visibility?: string | null;
    viewerIsMember?: boolean;
    viewerQuarryRole?: string | null;
    viewerIsGlobalAdmin?: boolean;
}): DiscoveryAccessLevel {
    if (options.viewerIsGlobalAdmin) {
        return "admin";
    }

    if (options.viewerQuarryRole === "admin" || options.viewerQuarryRole === "moderator") {
        return "staff";
    }

    if (options.visibility === "members") {
        return options.viewerIsMember ? "members" : "public";
    }

    if (options.visibility === "authenticated") {
        return "authenticated";
    }

    return "public";
}

export function resolveQueryDiscoveryAccessLevel(options: {
    visibility?: string | null;
    viewerIsMember?: boolean;
    viewerQuarryRole?: string | null;
    isHidden?: boolean | null;
    validationStatus?: string | null;
    viewerIsGlobalAdmin?: boolean;
}): DiscoveryAccessLevel | null {
    const requiresPrivilegedAccess = Boolean(options.isHidden) || Boolean(options.validationStatus && options.validationStatus !== "approved");

    if (requiresPrivilegedAccess) {
        if (options.viewerIsGlobalAdmin) {
            return "admin";
        }

        if (options.viewerQuarryRole === "admin" || options.viewerQuarryRole === "moderator") {
            return "staff";
        }

        return null;
    }

    return resolveQuarryDiscoveryAccessLevel({
        visibility: options.visibility,
        viewerIsMember: options.viewerIsMember,
        viewerQuarryRole: options.viewerQuarryRole,
        viewerIsGlobalAdmin: options.viewerIsGlobalAdmin,
    });
}