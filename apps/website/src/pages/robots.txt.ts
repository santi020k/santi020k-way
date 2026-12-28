import { renderRobotsTxt } from '@santi020k/site/astro'
import type { APIContext } from 'astro'

import { requireSite, textResponse } from '../lib/discovery'

export const GET = ({ site }: APIContext): Response => textResponse(renderRobotsTxt(requireSite(site).href))
