"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, LayoutDashboard, Flag, MessageSquare, PanelLeftClose, PanelLeftOpen, Settings, Shield, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import ThemeSwitcher from "./theme-switcher";
import type { QuarryNavigationOption } from "@/lib/quarries";

const SIDEBAR_COLLAPSE_STORAGE_KEY = "mq.sidebar.collapsed";
const SIDEBAR_NAVBAR_OFFSET_PX = 73;

const links = [
    { name: "Feed", href: "/", icon: LayoutDashboard },
    { name: "Communities", href: "/q", icon: Users },
    { name: "Messages", href: "/messages", icon: MessageSquare },
];

const adminLinks = [
    { name: "Instance Admin", href: "/admin", icon: Settings },
    { name: "Users", href: "/admin/users", icon: Users },
    { name: "Moderation", href: "/admin/reports", icon: Flag },
    { name: "History", href: "/admin/history", icon: Shield },
];

export default function Sidebar({
    isGlobalAdmin = false,
    adminQuarries = [],
}: {
    isGlobalAdmin?: boolean;
    adminQuarries?: QuarryNavigationOption[];
}) {
    const pathname = usePathname();
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [instanceSectionOpen, setInstanceSectionOpen] = useState(false);
    const [quarrySectionOpen, setQuarrySectionOpen] = useState(false);
    const quarryMatch = pathname.match(/^\/q\/([^/]+)/);
    const currentQuarry = quarryMatch ? decodeURIComponent(quarryMatch[1]) : null;
    const currentAdminQuarry = currentQuarry
        ? adminQuarries.find((quarry) => quarry.name === currentQuarry)
        : null;
    const canConfigureCurrentQuarry = isGlobalAdmin || currentAdminQuarry?.role === "admin";

    const quarryLinks = currentQuarry ? [
        { name: `q/${currentQuarry}`, href: `/q/${currentQuarry}`, icon: Shield },
        { name: "Submit Query", href: `/q/${currentQuarry}/submit`, icon: MessageSquare },
    ] : [];

    const quarryAdminLinks = currentQuarry && currentAdminQuarry
        ? [
            { name: "Mod Queue", href: `/q/${currentQuarry}/mod/queue`, icon: Flag },
            { name: "Mod History", href: `/q/${currentQuarry}/mod/history`, icon: Shield },
            ...(canConfigureCurrentQuarry
                ? [{ name: "Quarry Settings", href: `/q/${currentQuarry}/settings`, icon: Settings }]
                : []),
        ]
        : [];

    useEffect(() => {
        const storedValue = window.localStorage.getItem(SIDEBAR_COLLAPSE_STORAGE_KEY);
        setIsCollapsed(storedValue === "true");
    }, []);

    useEffect(() => {
        if (pathname.startsWith("/admin")) {
            setInstanceSectionOpen(true);
        }

        if (currentAdminQuarry) {
            setQuarrySectionOpen(true);
        }

        setMobileOpen(false);
    }, [pathname, currentAdminQuarry]);

    const toggleSidebar = () => {
        const nextValue = !isCollapsed;
        window.localStorage.setItem(SIDEBAR_COLLAPSE_STORAGE_KEY, String(nextValue));
        setIsCollapsed(nextValue);
    };

    const renderLink = (link: { name: string; href: string; icon: typeof LayoutDashboard }, options?: { tone?: "default" | "quarry" | "instance"; nested?: boolean; forceExpanded?: boolean }) => {
        const Icon = link.icon;
        const isActive = pathname === link.href || (link.href !== "/" && pathname.startsWith(`${link.href}${link.href.endsWith("/") ? "" : "/"}`)) || pathname === link.href;
        const tone = options?.tone || "default";
        const expanded = options?.forceExpanded || !isCollapsed;

        const baseClasses = tone === "instance"
            ? isActive
                ? "bg-red-500/10 text-red-700 shadow-[inset_0_0_0_1px_rgba(239,68,68,0.22)] dark:text-red-300"
                : "text-red-600 hover:bg-red-500/6 dark:text-red-400"
            : tone === "quarry"
                ? isActive
                    ? "bg-amber-500/12 text-amber-700 shadow-[inset_0_0_0_1px_rgba(245,158,11,0.22)] dark:text-amber-300"
                    : "text-amber-700 hover:bg-amber-500/6 dark:text-amber-300"
                : isActive
                    ? "bg-linear-to-r from-sky-500/15 via-sky-500/10 to-transparent text-foreground shadow-[inset_0_0_0_1px_rgba(56,189,248,0.25),0_14px_30px_-24px_rgba(14,165,233,0.75)]"
                    : "text-foreground/80 hover:bg-muted/60 hover:text-foreground";

        return (
            <Link
                key={link.name}
                href={link.href}
                title={!expanded ? link.name : undefined}
                onClick={() => setMobileOpen(false)}
                className={cn(
                    "group flex rounded-2xl py-3 text-sm font-semibold transition-all duration-200",
                    expanded ? "items-center gap-3 px-4" : "justify-center px-3",
                    options?.nested && expanded ? "ml-3" : "",
                    baseClasses,
                )}
            >
                <Icon className={cn("h-4 w-4 shrink-0 transition-transform duration-200", isActive ? "text-current" : "group-hover:-translate-y-0.5")} />
                {expanded && <span className="truncate">{link.name}</span>}
            </Link>
        );
    };

    const renderAdminSection = (options: {
        title: string;
        tone: "quarry" | "instance";
        links: typeof adminLinks;
        expanded: boolean;
        setExpanded: (nextValue: boolean) => void;
        forceExpanded?: boolean;
    }) => {
        if (options.links.length === 0) {
            return null;
        }

        const expanded = options.forceExpanded || !isCollapsed;

        return (
            <div>
                {expanded ? (
                    <button
                        type="button"
                        onClick={() => options.setExpanded(!options.expanded)}
                        className="mb-3 flex w-full items-center justify-between rounded-2xl border border-border/70 bg-card/70 px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground transition hover:border-sky-400/40 hover:text-foreground"
                    >
                        <span>{options.title}</span>
                        <ChevronDown className={cn("h-4 w-4 transition-transform", options.expanded ? "rotate-0" : "-rotate-90")} />
                    </button>
                ) : null}

                {(options.expanded || !expanded) && (
                    <div className="space-y-2">
                        {options.links.map((link) => renderLink(link, {
                            tone: options.tone,
                            nested: expanded,
                            forceExpanded: options.forceExpanded,
                        }))}
                    </div>
                )}
            </div>
        );
    };

    const navContent = (forceExpanded = false) => (
        <>
            <div className={cn("mb-6 flex", forceExpanded ? "justify-between" : "justify-end")}>
                {forceExpanded && (
                    <div>
                        <p className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-sky-600 dark:text-sky-400">Navigation</p>
                        <h2 className="mt-2 text-lg font-semibold tracking-tight">MindQuarry</h2>
                    </div>
                )}
                <button
                    type="button"
                    onClick={forceExpanded ? () => setMobileOpen(false) : toggleSidebar}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground transition hover:border-sky-400/70 hover:text-foreground"
                    aria-label={forceExpanded ? "Close navigation" : isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                >
                    {forceExpanded ? <PanelLeftClose className="h-4 w-4" /> : isCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                </button>
            </div>

            <nav className="flex-1 space-y-8 overflow-y-auto pr-1">
                <div className="space-y-2">
                    {links.map((link) => renderLink(link, { forceExpanded }))}
                </div>

                {quarryLinks.length > 0 && (
                    <div>
                        {(forceExpanded || !isCollapsed) && <h4 className="font-display mb-4 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Current Quarry</h4>}
                        <div className="space-y-2">
                            {quarryLinks.map((link) => renderLink(link, { forceExpanded }))}
                        </div>
                    </div>
                )}

                {renderAdminSection({
                    title: currentQuarry ? `q/${currentQuarry} Admin` : "Quarry Admin",
                    tone: "quarry",
                    links: quarryAdminLinks,
                    expanded: quarrySectionOpen,
                    setExpanded: setQuarrySectionOpen,
                    forceExpanded,
                })}

                {isGlobalAdmin && renderAdminSection({
                    title: "Instance Admin",
                    tone: "instance",
                    links: adminLinks,
                    expanded: instanceSectionOpen,
                    setExpanded: setInstanceSectionOpen,
                    forceExpanded,
                })}
            </nav>

            {(forceExpanded || !isCollapsed) && (
                <div className="space-y-3 border-t border-border/70 pt-4">
                    <ThemeSwitcher />
                </div>
            )}
        </>
    );

    return (
        <>
            <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="fixed bottom-4 right-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-sky-500/40 bg-card text-sky-700 shadow-[0_18px_32px_-20px_rgba(14,165,233,0.65)] transition hover:-translate-y-0.5 md:hidden dark:text-sky-300"
                aria-label="Open navigation"
            >
                <PanelLeftOpen className="h-5 w-5" />
            </button>

            <div
                className={cn(
                    "fixed inset-0 z-40 bg-black/45 transition-opacity md:hidden",
                    mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
                )}
                onClick={() => setMobileOpen(false)}
            />

            <aside
                className={cn(
                    "fixed left-0 z-50 w-[min(22rem,calc(100vw-1.5rem))] border-r border-border/70 bg-card px-5 py-6 shadow-2xl transition-transform md:hidden",
                    mobileOpen ? "translate-x-0" : "translate-x-[-110%]",
                )}
                style={{ top: `${SIDEBAR_NAVBAR_OFFSET_PX}px`, height: `calc(100dvh - ${SIDEBAR_NAVBAR_OFFSET_PX}px)` }}
            >
                <div className="flex h-full flex-col">
                    {navContent(true)}
                </div>
            </aside>

            <aside className={cn(
                "sticky hidden shrink-0 border-r border-border/70 bg-card md:block",
                isCollapsed ? "w-16" : "w-72"
            )} style={{ top: `${SIDEBAR_NAVBAR_OFFSET_PX}px`, height: `calc(100vh - ${SIDEBAR_NAVBAR_OFFSET_PX}px)` }}>
                <div className={cn("flex h-full flex-col py-6", isCollapsed ? "px-3" : "px-5")}>
                    {navContent(false)}
                </div>
            </aside>
        </>
    );
}
