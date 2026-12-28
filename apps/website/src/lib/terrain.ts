// Project successive ridges onto the page. The fixed sample positions keep the
// print identical across builds and let the SVG survive without JavaScript.
export const ridge = (row: number): string => {
  const z = row / 85

  const points = Array.from({ length: 201 }, (_point, column) => {
    const x = column / 200
    const peak = (center: number, spread: number) => Math.exp(-(((x - center) / spread) ** 2))

    const summit =
      peak(0.59 + z * 0.18, 0.17) * 185 + peak(0.34 - z * 0.14, 0.13) * 97

    const slope = Math.sin(14 * x + 7 * z) * 22 + Math.cos(28 * x - 5 * z) * 12

    const detail =
      Math.sin(57 * x + 8 * z) * 6 + Math.sin(123 * x - 14 * z) * 2.5

    const y =
      312 +
      z * 130 -
      summit * (1 - z) +
      slope +
      detail * (1 - z) -
      74 * peak(0.96, 0.2) -
      31 * peak(0.07, 0.13)

    return `${column * 4},${y.toFixed(1)}`
  })

  return `M${points.join(' ')}`
}
