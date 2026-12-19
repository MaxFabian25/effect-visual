export const scale = (
  unit: string,
  max: number,
  left = 8,
  right = 312,
  min = 0
) => ({
  axis: { left, right, min, max, unit },
  x: (value: number) => left + ((value - min) / (max - min)) * (right - left),
  span: (name: string, from: number, to: number) => ({
    name,
    unit,
    left: from,
    right: to
  }),
  end: (name: string, to: number) => ({ name, unit, right: to })
})
