const executeTakeFirst = jest.fn();
const execute = jest.fn();

function makeChain() {
    const chain = {
        select: jest.fn(() => chain),
        where: jest.fn(() => chain),
        orderBy: jest.fn(() => chain),
        executeTakeFirst,
        execute,
    };

    return chain;
}

const selectFrom = jest.fn(() => makeChain());

jest.mock('@/lib/db', () => ({
    db: {
        selectFrom: (...args: unknown[]) => selectFrom(...args),
    },
}));

const isGlobalAdmin = jest.fn();

jest.mock('@/lib/admin', () => ({
    isGlobalAdmin: (...args: unknown[]) => isGlobalAdmin(...args),
}));

jest.mock('@/lib/utils', () => ({
    generateUUID: jest.fn(() => 'test-uuid'),
}));

import {
    MODERATION_ACTION_BAN,
    MODERATION_ACTION_REVIEW,
    MODERATION_ACTION_SILENCE,
    REVIEW_MODE_NONE,
    REVIEW_MODE_QUERY,
    REVIEW_MODE_QUERY_AND_ANSWER,
    describeModerationAction,
    formatModerationDurationLabel,
    getEffectivePostingPolicy,
    getEscalatedDurationInput,
    getQuarryStaffRank,
    parseModerationDurationInput,
    resolvePostingPolicyRows,
    canApplyModerationToTarget,
    getNextModerationActionType,
    shouldReviewAnswer,
    shouldReviewQuery,
} from '@/lib/moderation';

describe('moderation helpers', () => {
    beforeEach(() => {
        executeTakeFirst.mockReset();
        execute.mockReset();
        selectFrom.mockClear();
        isGlobalAdmin.mockReset();
        isGlobalAdmin.mockResolvedValue(false);
    });

    it('parses supported custom duration units', () => {
        const baseDate = new Date('2026-05-26T12:00:00.000Z');

        const ninetyMinutes = parseModerationDurationInput('90m', baseDate);
        const threeWeeks = parseModerationDurationInput('3w', baseDate);
        const sixMonths = parseModerationDurationInput('6mo', baseDate);

        expect(ninetyMinutes.ok).toBe(true);
        expect(ninetyMinutes.normalizedInput).toBe('90m');
        expect(ninetyMinutes.timeoutUntil?.toISOString()).toBe('2026-05-26T13:30:00.000Z');

        expect(threeWeeks.ok).toBe(true);
        expect(threeWeeks.normalizedInput).toBe('3w');
        expect(threeWeeks.timeoutUntil?.toISOString()).toBe('2026-06-16T12:00:00.000Z');

        expect(sixMonths.ok).toBe(true);
        expect(sixMonths.normalizedInput).toBe('6mo');
        expect(sixMonths.timeoutUntil?.getUTCFullYear()).toBe(2026);
        expect(sixMonths.timeoutUntil?.getUTCMonth()).toBe(10);
        expect(sixMonths.timeoutUntil?.getUTCDate()).toBe(26);
    });

    it('treats empty and permanent duration inputs as permanent', () => {
        expect(parseModerationDurationInput('').isPermanent).toBe(true);
        expect(parseModerationDurationInput('perm').isPermanent).toBe(true);
        expect(parseModerationDurationInput('permanent').timeoutUntil).toBeNull();
    });

    it('rejects invalid duration strings', () => {
        const result = parseModerationDurationInput('later maybe');

        expect(result.ok).toBe(false);
        expect(result.error).toContain('Enter a duration');
    });

    it('describes moderation actions for the UI', () => {
        expect(describeModerationAction(MODERATION_ACTION_BAN)).toBe('Ban');
        expect(describeModerationAction(MODERATION_ACTION_SILENCE)).toBe('Silence');
        expect(describeModerationAction(MODERATION_ACTION_REVIEW)).toBe('Force Review');
    });

    it('formats permanent moderation durations for listing cards', () => {
        expect(formatModerationDurationLabel(null, null)).toBe('Permanent');
        expect(formatModerationDurationLabel('7d', null)).toBe('7d');
    });

    it('maps review and silence actions to the next stronger moderation level', () => {
        expect(getNextModerationActionType(MODERATION_ACTION_REVIEW)).toBe(MODERATION_ACTION_SILENCE);
        expect(getNextModerationActionType(MODERATION_ACTION_SILENCE)).toBe(MODERATION_ACTION_BAN);
        expect(getNextModerationActionType(MODERATION_ACTION_BAN)).toBe(MODERATION_ACTION_BAN);
    });

    it('uses stronger default durations for escalated moderation actions', () => {
        expect(getEscalatedDurationInput(MODERATION_ACTION_REVIEW)).toBe('24h');
        expect(getEscalatedDurationInput(MODERATION_ACTION_SILENCE)).toBe('7d');
        expect(getEscalatedDurationInput(MODERATION_ACTION_BAN)).toBe('perm');
    });

    it('applies posting policy precedence from defaults to user overrides', () => {
        const policy = resolvePostingPolicyRows({
            instanceDefault: {
                id: 'instance-default',
                quarry_id: null,
                user_id: null,
                review_mode: REVIEW_MODE_QUERY,
                can_post_queries: true,
                can_post_answers: true,
            },
            quarryDefault: {
                id: 'quarry-default',
                quarry_id: 'quarry-1',
                user_id: null,
                review_mode: REVIEW_MODE_QUERY_AND_ANSWER,
                can_post_queries: true,
                can_post_answers: true,
            },
            instanceUser: {
                id: 'instance-user',
                quarry_id: null,
                user_id: 'user-1',
                review_mode: 'none',
                can_post_queries: true,
                can_post_answers: false,
            },
            quarryUser: {
                id: 'quarry-user',
                quarry_id: 'quarry-1',
                user_id: 'user-1',
                review_mode: REVIEW_MODE_QUERY,
                can_post_queries: false,
                can_post_answers: true,
            },
        });

        expect(policy).toEqual({
            reviewMode: REVIEW_MODE_QUERY,
            canPostQueries: false,
            canPostAnswers: true,
            canSendMessages: true,
            canAccessQuarry: true,
            activeRestrictions: [],
        });
        expect(shouldReviewQuery(policy)).toBe(true);
        expect(shouldReviewAnswer(policy)).toBe(false);
    });

    it('falls back to the quarry review mode when no quarry default policy exists', async () => {
        executeTakeFirst
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: 'quarry-1', content_review_mode: REVIEW_MODE_QUERY_AND_ANSWER });
        execute.mockResolvedValueOnce([]);

        await expect(getEffectivePostingPolicy({ quarryId: 'quarry-1', userId: 'user-1' })).resolves.toEqual({
            reviewMode: REVIEW_MODE_QUERY_AND_ANSWER,
            canPostQueries: true,
            canPostAnswers: true,
            canSendMessages: true,
            canAccessQuarry: true,
            activeRestrictions: [],
        });

        expect(selectFrom).toHaveBeenCalledWith('quarries');
        expect(selectFrom).toHaveBeenCalledWith('bans_and_timeouts');
    });

    it('lets instance admins bypass posting restrictions entirely', async () => {
        isGlobalAdmin.mockResolvedValue(true);

        await expect(getEffectivePostingPolicy({ quarryId: 'quarry-1', userId: 'admin-1' })).resolves.toEqual({
            reviewMode: REVIEW_MODE_NONE,
            canPostQueries: true,
            canPostAnswers: true,
            canSendMessages: true,
            canAccessQuarry: true,
            activeRestrictions: [],
        });

        expect(selectFrom).not.toHaveBeenCalled();
    });

    it('ranks quarry staff roles for target protection checks', () => {
        expect(getQuarryStaffRank('admin')).toBe(2);
        expect(getQuarryStaffRank('moderator')).toBe(1);
        expect(getQuarryStaffRank('member')).toBe(0);
        expect(getQuarryStaffRank(null)).toBe(0);
    });

    it('blocks same-role and higher-role moderation targets', () => {
        expect(canApplyModerationToTarget({ actorQuarryRole: 'admin', targetQuarryRole: 'admin' })).toBe(false);
        expect(canApplyModerationToTarget({ actorQuarryRole: 'moderator', targetQuarryRole: 'moderator' })).toBe(false);
        expect(canApplyModerationToTarget({ actorQuarryRole: 'moderator', targetQuarryRole: 'admin' })).toBe(false);
        expect(canApplyModerationToTarget({ actorQuarryRole: 'admin', targetQuarryRole: 'moderator' })).toBe(true);
        expect(canApplyModerationToTarget({ actorQuarryRole: 'admin', targetIsGlobalAdmin: true })).toBe(false);
        expect(canApplyModerationToTarget({ actorIsGlobalAdmin: true, targetQuarryRole: 'admin' })).toBe(true);
        expect(canApplyModerationToTarget({ actorIsGlobalAdmin: true, targetIsGlobalAdmin: true })).toBe(false);
    });
});