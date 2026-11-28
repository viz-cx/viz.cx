import { sql } from './db'
import { COMMUNITY_NAME } from './post-io'

export const isAdmin = (account: string, admins = process.env.ADMIN_ACCOUNTS ?? ''): boolean =>
  admins.split(',').map(s => s.trim()).filter(Boolean).includes(account)

export function validateCommunityInput(body: unknown, needName: boolean): { name: string; title: string; description: string } | null {
  if (typeof body !== 'object' || body === null) return null
  const b = body as Record<string, unknown>
  const name = typeof b.name === 'string' ? b.name.trim().toLowerCase() : ''
  if (needName && !COMMUNITY_NAME.test(name)) return null
  const title = (typeof b.title === 'string' ? b.title.trim() : '') || name
  const description = typeof b.description === 'string' ? b.description.trim() : ''
  if (!title || title.length > 60 || description.length > 500) return null
  return { name, title, description }
}

export const isOwner = async (community: string, account: string): Promise<boolean> =>
  isAdmin(account) || (await sql`select 1 from communities where name = ${community} and owner = ${account}`).length > 0

// Moderator = the owner, a member with role 'mod', or a site admin.
export const modOf = async (community: string | null, account: string | null): Promise<boolean> =>
  !!community && !!account && (isAdmin(account) || (await sql`
    select 1 from communities c where c.name = ${community} and (c.owner = ${account} or exists (
      select 1 from community_members m where m.community = c.name and m.account = ${account} and m.role = 'mod'))`).length > 0)
