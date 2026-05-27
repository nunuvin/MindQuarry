CREATE EXTENSION IF NOT EXISTS pgcrypto;

SET search_path TO mq_public, mqauth;

BEGIN;

-- Rerunnable Playwright seed data.
-- Users:
--   playwright  -> global admin, quarry admin
--   playwright1 -> quarry moderator
--   playwright2 -> quarry member
--   playwright3 -> authenticated non-member for access-control coverage
-- Shared password for all seeded accounts: Playwright_1

INSERT INTO mq_public.site_settings (
    id,
    registration_enabled,
    admin_monitoring_dms,
    simplified_mode_enabled,
    chat_report_context_size
)
VALUES (
    1,
    true,
    false,
    false,
    100
)
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE mq_playwright_seed_users (
    username TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL,
    display_username TEXT NOT NULL,
    app_role TEXT NOT NULL,
    bio TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO mq_playwright_seed_users (
    username,
    email,
    full_name,
    display_username,
    app_role,
    bio
)
VALUES
    ('playwright',  'playwright@example.com',  'Playwright Admin',  'playwright',  'admin', 'Primary Playwright admin account for authenticated, admin, and moderation coverage.'),
    ('playwright1', 'playwright1@example.com', 'Playwright User 1', 'playwright1', 'user',  'Seeded moderator account for Playwright member and moderation flows.'),
    ('playwright2', 'playwright2@example.com', 'Playwright User 2', 'playwright2', 'user',  'Seeded quarry member account for Playwright coverage.'),
    ('playwright3', 'playwright3@example.com', 'Playwright User 3', 'playwright3', 'user',  'Seeded authenticated non-member account for Playwright access-control coverage.');

UPDATE mqauth."user" existing_user
SET
    "name" = seed.full_name,
    "email" = seed.email,
    "emailVerified" = true,
    "displayUsername" = seed.display_username,
    "role" = seed.app_role,
    "banned" = false,
    "banReason" = NULL,
    "banExpires" = NULL,
    "updatedAt" = NOW()
FROM mq_playwright_seed_users seed
WHERE lower(existing_user."username") = lower(seed.username);

INSERT INTO mqauth."user" (
    "id",
    "name",
    "email",
    "emailVerified",
    "image",
    "createdAt",
    "updatedAt",
    "username",
    "displayUsername",
    "role",
    "banned",
    "banReason",
    "banExpires"
)
SELECT
    gen_random_uuid()::text,
    seed.full_name,
    seed.email,
    true,
    NULL,
    NOW(),
    NOW(),
    seed.username,
    seed.display_username,
    seed.app_role,
    false,
    NULL,
    NULL
FROM mq_playwright_seed_users seed
WHERE NOT EXISTS (
    SELECT 1
    FROM mqauth."user" existing_user
    WHERE lower(existing_user."username") = lower(seed.username)
);

CREATE TEMP TABLE mq_playwright_resolved_users ON COMMIT DROP AS
SELECT
    auth_user."id",
    auth_user."username",
    seed.bio
FROM mqauth."user" auth_user
INNER JOIN mq_playwright_seed_users seed
    ON lower(auth_user."username") = lower(seed.username);

UPDATE mq_public.profiles profile
SET
    bio = resolved_user.bio,
    profile_visibility = 'public',
    messaging_privacy = 'anyone',
    mention_notifications = 'all',
    force_password_reset = false,
    updated_at = NOW()
FROM mq_playwright_resolved_users resolved_user
WHERE profile.user_id = resolved_user."id";

INSERT INTO mq_public.profiles (
    user_id,
    bio,
    reputation,
    questions_asked,
    replies_provided,
    replies_accepted,
    active_bans_count,
    profile_visibility,
    messaging_privacy,
    mention_notifications,
    force_password_reset,
    created_at,
    updated_at
)
SELECT
    resolved_user."id",
    resolved_user.bio,
    0,
    0,
    0,
    0,
    0,
    'public',
    'anyone',
    'all',
    false,
    NOW(),
    NOW()
FROM mq_playwright_resolved_users resolved_user
WHERE NOT EXISTS (
    SELECT 1
    FROM mq_public.profiles profile
    WHERE profile.user_id = resolved_user."id"
);

UPDATE mqauth."account" account
SET
    "accountId" = resolved_user."id",
    "password" = '497fceba5485cd7c558f32a27e4f54ac:cbc3c4edc10b425c68f4d3eeb09a9b4fff6e3ac706a57babc226e8c37390ec113588f7b96dc5c9a53ddb7603690e8f5d007ab53a550c604747c8e5c236182cae',
    "updatedAt" = NOW()
FROM mq_playwright_resolved_users resolved_user
WHERE account."userId" = resolved_user."id"
  AND account."providerId" = 'credential';

INSERT INTO mqauth."account" (
    "id",
    "userId",
    "accountId",
    "providerId",
    "password",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    resolved_user."id",
    resolved_user."id",
    'credential',
    '497fceba5485cd7c558f32a27e4f54ac:cbc3c4edc10b425c68f4d3eeb09a9b4fff6e3ac706a57babc226e8c37390ec113588f7b96dc5c9a53ddb7603690e8f5d007ab53a550c604747c8e5c236182cae',
    NOW(),
    NOW()
FROM mq_playwright_resolved_users resolved_user
WHERE NOT EXISTS (
    SELECT 1
    FROM mqauth."account" account
    WHERE account."userId" = resolved_user."id"
      AND account."providerId" = 'credential'
);

DELETE FROM mq_public.global_admins global_admin
USING mq_playwright_resolved_users resolved_user
WHERE global_admin.user_id = resolved_user."id"
  AND resolved_user."username" IN ('playwright1', 'playwright2', 'playwright3');

INSERT INTO mq_public.global_admins (
    user_id,
    granted_by_id,
    created_at
)
SELECT
    resolved_user."id",
    resolved_user."id",
    NOW()
FROM mq_playwright_resolved_users resolved_user
WHERE resolved_user."username" = 'playwright'
  AND NOT EXISTS (
      SELECT 1
      FROM mq_public.global_admins global_admin
      WHERE global_admin.user_id = resolved_user."id"
  );

UPDATE mq_public.site_settings settings
SET first_admin_user_id = COALESCE(settings.first_admin_user_id, resolved_user."id")
FROM mq_playwright_resolved_users resolved_user
WHERE settings.id = 1
  AND resolved_user."username" = 'playwright';

UPDATE mq_public.quarries quarry
SET
    description = 'Seeded members-only quarry for Playwright admin, member, moderator, and access-control coverage.',
    min_rep_to_post = 0,
    min_rep_to_reply = 0,
    custom_ban_template = NULL,
    is_invite_only = true,
    visibility = 'members',
    allow_user_tags = true,
    content_review_mode = 'none'
WHERE lower(quarry.name) = 'playwright';

INSERT INTO mq_public.quarries (
    id,
    name,
    description,
    min_rep_to_post,
    min_rep_to_reply,
    custom_ban_template,
    is_invite_only,
    visibility,
    allow_user_tags,
    content_review_mode,
    created_at
)
SELECT
    gen_random_uuid(),
    'playwright',
    'Seeded members-only quarry for Playwright admin, member, moderator, and access-control coverage.',
    0,
    0,
    NULL,
    true,
    'members',
    true,
    'none',
    NOW()
WHERE NOT EXISTS (
    SELECT 1
    FROM mq_public.quarries quarry
    WHERE lower(quarry.name) = 'playwright'
);

CREATE TEMP TABLE mq_playwright_quarry ON COMMIT DROP AS
SELECT
    quarry.id,
    quarry.name
FROM mq_public.quarries quarry
WHERE lower(quarry.name) = 'playwright';

DELETE FROM mq_public.quarry_members quarry_member
USING mq_playwright_quarry quarry, mq_playwright_resolved_users resolved_user
WHERE quarry_member.quarry_id = quarry.id
  AND quarry_member.user_id = resolved_user."id"
  AND resolved_user."username" = 'playwright3';

UPDATE mq_public.quarry_members quarry_member
SET role = CASE resolved_user."username"
    WHEN 'playwright' THEN 'admin'
    WHEN 'playwright1' THEN 'moderator'
    ELSE 'member'
END
FROM mq_playwright_quarry quarry, mq_playwright_resolved_users resolved_user
WHERE quarry_member.quarry_id = quarry.id
  AND quarry_member.user_id = resolved_user."id"
  AND resolved_user."username" IN ('playwright', 'playwright1', 'playwright2');

INSERT INTO mq_public.quarry_members (
    quarry_id,
    user_id,
    role,
    created_at
)
SELECT
    quarry.id,
    resolved_user."id",
    CASE resolved_user."username"
        WHEN 'playwright' THEN 'admin'
        WHEN 'playwright1' THEN 'moderator'
        ELSE 'member'
    END,
    NOW()
FROM mq_playwright_quarry quarry
JOIN mq_playwright_resolved_users resolved_user
    ON resolved_user."username" IN ('playwright', 'playwright1', 'playwright2')
WHERE NOT EXISTS (
    SELECT 1
    FROM mq_public.quarry_members quarry_member
    WHERE quarry_member.quarry_id = quarry.id
      AND quarry_member.user_id = resolved_user."id"
);

COMMIT;

SELECT
    seeded_users."username",
    seeded_users."email",
    COALESCE(global_admins.user_id IS NOT NULL, false) AS is_global_admin,
    quarry_members.role AS playwright_quarry_role
FROM mqauth."user" seeded_users
LEFT JOIN mq_public.global_admins global_admins
    ON global_admins.user_id = seeded_users."id"
LEFT JOIN mq_public.quarries quarries
    ON quarries.name = 'playwright'
LEFT JOIN mq_public.quarry_members quarry_members
    ON quarry_members.quarry_id = quarries.id
   AND quarry_members.user_id = seeded_users."id"
WHERE seeded_users."username" IN ('playwright', 'playwright1', 'playwright2', 'playwright3')
ORDER BY seeded_users."username";