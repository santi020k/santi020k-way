import { searchIndex } from '../lib/handbook'

export const GET = (): Response => Response.json(searchIndex)
