import { isSupabaseConfigured } from './supabaseClient'
import * as supabaseReactionsRepo from './supabaseReactionsRepo'

/**
 * Фасад реакций.
 *
 * Реакции живут только в Supabase — вместе с комментариями. Отсутствие таблицы
 * или RPC не ломает страницу: useCommentReactions перехватывает ошибку и просто
 * не показывает чипы.
 */
export const reactionsAvailable = isSupabaseConfigured

export const reactionsRepository = isSupabaseConfigured ? supabaseReactionsRepo : null
