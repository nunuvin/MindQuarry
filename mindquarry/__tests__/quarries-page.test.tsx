import { render, screen } from '@testing-library/react'

import QuarriesIndex from '@/app/q/page'

const quarriesChain = {
  selectAll: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  execute: jest.fn(),
}

const quarryMembersChain = {
  select: jest.fn(),
  where: jest.fn(),
  execute: jest.fn(),
}

quarriesChain.selectAll.mockReturnValue(quarriesChain)
quarriesChain.where.mockReturnValue(quarriesChain)
quarriesChain.orderBy.mockReturnValue(quarriesChain)
quarryMembersChain.select.mockReturnValue(quarryMembersChain)
quarryMembersChain.where.mockReturnValue(quarryMembersChain)

jest.mock('@/lib/settings', () => ({
  getSiteSettings: jest.fn().mockResolvedValue({
    simplified_mode_enabled: false,
  }),
}))

const getSession = jest.fn().mockResolvedValue(null)

jest.mock('@/lib/auth', () => ({
  auth: {
    api: {
      getSession: (...args: unknown[]) => getSession(...args),
    },
  },
}))

const isGlobalAdmin = jest.fn().mockResolvedValue(false)

jest.mock('@/lib/admin', () => ({
  isGlobalAdmin: (...args: unknown[]) => isGlobalAdmin(...args),
}))

jest.mock('@/lib/visibility', () => ({
  buildQuarryAccessCondition: jest.fn(() => 'access-condition'),
  getQuarryVisibility: (quarry: { visibility?: string | null }) => quarry.visibility || 'public',
}))

jest.mock('next/headers', () => ({
  headers: () => new Map(),
}))

jest.mock('@/lib/discoveryAccess', () => ({
  resolveQuarryDiscoveryAccessLevel: ({ visibility, viewerIsGlobalAdmin, viewerQuarryRole, viewerIsMember }: { visibility?: string | null; viewerIsGlobalAdmin?: boolean; viewerQuarryRole?: string | null; viewerIsMember?: boolean }) => {
    if (viewerIsGlobalAdmin) return 'admin'
    if (viewerQuarryRole === 'admin' || viewerQuarryRole === 'moderator') return 'staff'
    if (visibility === 'members' && viewerIsMember) return 'members'
    if (visibility === 'authenticated') return 'authenticated'
    return 'public'
  },
  getDiscoveryAccessDecoration: (accessLevel: string) => ({
    label: accessLevel,
    badge: accessLevel === 'admin' ? 'Instance Admin' : accessLevel === 'authenticated' ? 'Signed-in' : accessLevel === 'members' ? 'Member' : accessLevel === 'staff' ? 'Quarry Staff' : 'Public',
    badgeClassName: `badge-${accessLevel}`,
    card: `card-${accessLevel}`,
    swatchClassName: `swatch-${accessLevel}`,
  }),
}))

jest.mock('@/lib/db', () => ({
  db: {
    selectFrom: jest.fn((table: string) => {
      if (table === 'quarries') return quarriesChain
      if (table === 'quarry_members') return quarryMembersChain
      throw new Error(`Unexpected table ${table}`)
    }),
  },
}))

describe('Quarries index page', () => {
  beforeEach(() => {
    getSession.mockResolvedValue(null)
    isGlobalAdmin.mockResolvedValue(false)
    quarriesChain.execute.mockResolvedValue([
      {
        id: 'quarry-1',
        name: 'javascript',
        description: 'JavaScript questions, debugging, and architecture tradeoffs.',
        visibility: 'public',
      },
    ])
    quarryMembersChain.execute.mockResolvedValue([])
  })

  it('renders the quarries heading', async () => {
    const Component = await QuarriesIndex()

    render(Component)

    expect(screen.getByRole('heading', { name: 'Quarries' })).toBeInTheDocument()
  })

  it('renders the create quarry action', async () => {
    const Component = await QuarriesIndex()

    render(Component)

    expect(screen.getByRole('link', { name: 'Create Quarry' })).toBeInTheDocument()
  })

  it('renders a visible quarry card', async () => {
    const Component = await QuarriesIndex()

    render(Component)

    expect(screen.getByRole('link', { name: /q\/javascript/i })).toBeInTheDocument()
    expect(screen.getByText('JavaScript questions, debugging, and architecture tradeoffs.')).toBeInTheDocument()
  })

  it('renders non-public quarries for instance admins with admin visibility badges', async () => {
    getSession.mockResolvedValue({
      user: { id: 'admin-1', name: 'Instance Admin' },
    })
    isGlobalAdmin.mockResolvedValue(true)
    quarriesChain.execute.mockResolvedValue([
      {
        id: 'quarry-1',
        name: 'javascript',
        description: 'Public quarry.',
        visibility: 'public',
      },
      {
        id: 'quarry-2',
        name: 'staff-lounge',
        description: 'Members only quarry.',
        visibility: 'members',
      },
      {
        id: 'quarry-3',
        name: 'signed-in-lobby',
        description: 'Authenticated quarry.',
        visibility: 'authenticated',
      },
    ])

    const Component = await QuarriesIndex()

    render(Component)

    expect(screen.getByRole('link', { name: /q\/staff-lounge/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /q\/signed-in-lobby/i })).toBeInTheDocument()
    expect(screen.getAllByText('Instance Admin').length).toBeGreaterThan(0)
  })
})