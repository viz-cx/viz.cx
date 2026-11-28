export type Lang = 'en' | 'ru'
export interface EditorBlock { id?: string; type: string; data: Record<string, unknown> }
export interface EditorDoc { time?: number; version?: string; blocks: EditorBlock[] }
// Rows as postgres.js returns them (camelCase columns, int8 → string, null for empty).
export interface Post {
  id: string; author: string; slug: string; lang: Lang; title: string
  blocks: EditorDoc; tags: string[]; excerpt: string; coverImage: string | null
  status: 'draft' | 'published'; createdAt: Date; updatedAt: Date; deletedAt: Date | null
  url: string | null; score: number; ups: number; downs: number; community: string | null; awardCount: number; awardViz: number
  commentCount?: number; myVote?: number | null   // only from listPosts
}
// remote* are set only for comments that arrived over ActivityPub. For those,
// `author` holds the handle text (there is no local profile to link to).
export interface CommentDoc {
  id: string; postId: string; author: string; parentId: string | null; body: string
  createdAt: Date; deletedAt: Date | null
  remoteActor: string | null; remoteHandle: string | null; remoteObject: string | null
  score: number; ups: number; downs: number; awardCount: number; awardViz: number; myVote?: number | null
}
export interface Community { name: string; title: string; description: string; owner: string; createdAt: Date }
export interface Follow { follower: string; following: string; createdAt: Date }
export interface Profile { account: string; about: string | null; preferredLang: Lang | null; createdAt: Date }
// A fediverse post from a followed remote actor; `handle` comes from the viewer's ap_following row.
export interface RemotePost {
  objectId: string; actorId: string; title: string | null; body: string; url: string
  publishedAt: Date; handle: string
}
export interface RemoteFollowing { actorId: string; handle: string; accepted: boolean }
