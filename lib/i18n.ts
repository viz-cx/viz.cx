import type { Lang } from './types'
export const LANGS: Lang[] = ['en', 'ru']
export const isLang = (x: string): x is Lang => (LANGS as string[]).includes(x)
export const dict = {
  en: { 'nav.latest': 'Latest', 'nav.feed': 'Feed', 'nav.write': 'Write', 'nav.login': 'Log in', 'nav.logout': 'Log out',
        'post.award': 'Award VIZ', 'post.awardsLabel': 'awards', 'post.customPct': 'custom %', 'post.comments': 'Comments', 'post.follow': 'Follow', 'post.unfollow': 'Unfollow',
        'write.title': 'Title', 'write.publish': 'Publish', 'write.draft': 'Save draft', 'write.tags': 'Tags (comma-separated)',
        'comments.reply': 'Reply', 'comments.cancel': 'Cancel', 'comments.submit': 'Post', 'comments.placeholder': 'Write a comment…', 'comments.login': 'Log in to comment',
        'nav.communities': 'Communities', 'sort.awarded': 'Awarded', 'window.day': 'Today', 'window.week': 'Week', 'window.month': 'Month', 'window.year': 'Year', 'window.all': 'All time',
        'write.community': 'No community', 'write.duplicate': 'Already submitted:', 'comments.delete': 'Delete', 'comments.deleted': '[deleted]', 'confirm.sure': 'Are you sure?',
        'post.delete': 'Delete post', 'post.removeFromCommunity': 'Remove from community', 'c.create': 'Create a community', 'c.name': 'name (a-z, 0-9, _)', 'c.title': 'Title', 'c.description': 'Description',
        'c.join': 'Join', 'c.leave': 'Leave', 'c.members': 'members', 'c.mods': 'Moderators', 'c.addMod': 'Add moderator', 'c.account': 'VIZ account', 'c.removeMod': 'remove', 'c.save': 'Save', 'c.settings': 'Community settings',
        'c.empty': 'No communities yet.', 'c.submit': 'Submit a post', 'karma.post': 'post karma', 'karma.comment': 'comment karma', 'karma.awards': 'awards received',
        'nav.older': 'Older →', 'sort.hot': 'Hot', 'sort.new': 'New', 'sort.top': 'Top', 'write.url': 'Link (optional) — https://…', 'post.commentsCount': 'comments', 'vote.up': 'Upvote', 'vote.down': 'Downvote', 'vote.upCost': 'Upvote: awards the author 1% of your energy', 'vote.downCost': 'Downvote: sends 1% of your energy to cx.id', 'feed.empty': 'Follow some authors — their posts appear here.', 'tag.empty': 'No posts yet.', 'profile.drafts': 'Drafts',
        'post.fediverse': '{likes} likes · {boosts} boosts from the fediverse',
        'feed.remote.label': 'Follow a fediverse account', 'feed.remote.pending': 'pending', 'feed.remote.notFound': 'Account not found or not reachable.', 'feed.remote.error': 'Could not follow. Try again later.' },
  ru: { 'nav.latest': 'Свежее', 'nav.feed': 'Лента', 'nav.write': 'Написать', 'nav.login': 'Войти', 'nav.logout': 'Выйти',
        'post.award': 'Наградить VIZ', 'post.awardsLabel': 'наград', 'post.customPct': 'свой %', 'post.comments': 'Комментарии', 'post.follow': 'Подписаться', 'post.unfollow': 'Отписаться',
        'write.title': 'Заголовок', 'write.publish': 'Опубликовать', 'write.draft': 'Сохранить черновик', 'write.tags': 'Теги (через запятую)',
        'comments.reply': 'Ответить', 'comments.cancel': 'Отмена', 'comments.submit': 'Отправить', 'comments.placeholder': 'Написать комментарий…', 'comments.login': 'Войдите, чтобы оставить комментарий',
        'nav.communities': 'Сообщества', 'sort.awarded': 'Награждённое', 'window.day': 'Сегодня', 'window.week': 'Неделя', 'window.month': 'Месяц', 'window.year': 'Год', 'window.all': 'За всё время',
        'write.community': 'Без сообщества', 'write.duplicate': 'Уже публиковалось:', 'comments.delete': 'Удалить', 'comments.deleted': '[удалено]', 'confirm.sure': 'Вы уверены?',
        'post.delete': 'Удалить пост', 'post.removeFromCommunity': 'Убрать из сообщества', 'c.create': 'Создать сообщество', 'c.name': 'имя (a-z, 0-9, _)', 'c.title': 'Название', 'c.description': 'Описание',
        'c.join': 'Вступить', 'c.leave': 'Выйти', 'c.members': 'участников', 'c.mods': 'Модераторы', 'c.addMod': 'Добавить модератора', 'c.account': 'Аккаунт VIZ', 'c.removeMod': 'убрать', 'c.save': 'Сохранить', 'c.settings': 'Настройки сообщества',
        'c.empty': 'Сообществ пока нет.', 'c.submit': 'Написать пост', 'karma.post': 'карма постов', 'karma.comment': 'карма комментариев', 'karma.awards': 'получено наград',
        'nav.older': 'Старее →', 'sort.hot': 'Горячее', 'sort.new': 'Новое', 'sort.top': 'Лучшее', 'write.url': 'Ссылка (необязательно) — https://…', 'post.commentsCount': 'комментариев', 'vote.up': 'За', 'vote.down': 'Против', 'vote.upCost': 'За: 1% вашей энергии автору', 'vote.downCost': 'Против: 1% вашей энергии на cx.id', 'feed.empty': 'Подпишитесь на авторов — их посты появятся здесь.', 'tag.empty': 'Постов пока нет.', 'profile.drafts': 'Черновики',
        'post.fediverse': '{likes} лайков · {boosts} репостов из федивёрса',
        'feed.remote.label': 'Подписаться на аккаунт из федивёрса', 'feed.remote.pending': 'ожидает', 'feed.remote.notFound': 'Аккаунт не найден или недоступен.', 'feed.remote.error': 'Не удалось подписаться. Попробуйте позже.' },
} as const satisfies Record<Lang, Record<string, string>>
export type DictKey = keyof typeof dict.en
export const t = (lang: Lang, key: DictKey): string => dict[lang][key] ?? key
export const langHref = (lang: Lang, path: string): string =>
  lang === 'en' ? path : path === '/' ? '/ru' : `/ru${path}`
