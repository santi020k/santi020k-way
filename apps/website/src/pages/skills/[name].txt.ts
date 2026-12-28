import type { APIContext } from 'astro'

import { skills } from '../../lib/handbook'

export const getStaticPaths = () => skills.map(({ title, source }) => ({
  params: { name: title },
  props: { source }
}))

export const GET = ({ props }: APIContext<{ source: string }>): Response => new Response(props.source, {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' }
})
