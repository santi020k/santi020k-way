import { ridge } from '../lib/terrain'

export const GET = (): Response => {
  const paths = Array.from({ length: 86 }, (_, row) =>
    `<path d="${ridge(row)}"${row % 7 === 0 ? ' stroke-dasharray="2 3"' : ''}/>`
  )

  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg"><g id="ridges" fill="none" stroke="currentColor" stroke-width="1.25">${paths.join('')}</g></svg>`,
    { headers: { 'Content-Type': 'image/svg+xml' } }
  )
}
