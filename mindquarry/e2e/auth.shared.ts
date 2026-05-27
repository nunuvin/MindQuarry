import path from 'path'
import { promises as fs } from 'fs'

export const authStateDir = path.join(process.cwd(), 'playwright', '.auth')
export const authStatePath = path.join(authStateDir, 'user.json')
export const authStatePaths = {
  admin: authStatePath,
  moderator: path.join(authStateDir, 'moderator.json'),
  member: path.join(authStateDir, 'member.json'),
  outsider: path.join(authStateDir, 'outsider.json'),
} as const

const repoEnvPath = path.join(process.cwd(), '..', '.env')

export type PlaywrightCredentials = {
  username: string
  password: string
  email: string
}

export type PlaywrightSeededUser = {
  key: keyof typeof authStatePaths
  username: string
  email: string
  password: string
  storageStatePath: string
}

function parseEnvValue(rawValue: string) {
  const trimmed = rawValue.trim()

  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }

  return trimmed
}

function addEmailSuffix(email: string, suffix: string) {
  const atIndex = email.indexOf('@')

  if (atIndex === -1) {
    throw new Error(`Invalid Playwright email address: ${email}`)
  }

  return `${email.slice(0, atIndex)}${suffix}${email.slice(atIndex)}`
}

export function buildSeededPlaywrightUsers(credentials: PlaywrightCredentials): PlaywrightSeededUser[] {
  return [
    {
      key: 'admin',
      username: credentials.username,
      email: credentials.email,
      password: credentials.password,
      storageStatePath: authStatePaths.admin,
    },
    {
      key: 'moderator',
      username: `${credentials.username}1`,
      email: addEmailSuffix(credentials.email, '1'),
      password: credentials.password,
      storageStatePath: authStatePaths.moderator,
    },
    {
      key: 'member',
      username: `${credentials.username}2`,
      email: addEmailSuffix(credentials.email, '2'),
      password: credentials.password,
      storageStatePath: authStatePaths.member,
    },
    {
      key: 'outsider',
      username: `${credentials.username}3`,
      email: addEmailSuffix(credentials.email, '3'),
      password: credentials.password,
      storageStatePath: authStatePaths.outsider,
    },
  ]
}

export async function readPlaywrightCredentials(): Promise<PlaywrightCredentials> {
  const envText = await fs.readFile(repoEnvPath, 'utf8')
  const entries = new Map<string, string>()

  for (const rawLine of envText.split(/\r?\n/)) {
    const line = rawLine.trim()

    if (!line || line.startsWith('#')) {
      continue
    }

    const separatorIndex = line.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }

    const key = line.slice(0, separatorIndex).trim().toLowerCase()
    const value = parseEnvValue(line.slice(separatorIndex + 1))
    entries.set(key, value)
  }

  const username = entries.get('test_user') || ''
  const password = entries.get('test_password') || ''
  const email = entries.get('test_email') || ''

  if (!username || !password || !email) {
    throw new Error('Missing Playwright test credentials in the repo-root .env file.')
  }

  return { username, password, email }
}