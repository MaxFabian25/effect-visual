// The last digit of a sine or cosine depends on the machine. `check` rebuilds a page and compares every byte, also on
// another machine, so drawings use nine decimals.
const round = (value: number) => Number(value.toFixed(9))

export const cos = (radians: number) => round(Math.cos(radians))
export const sin = (radians: number) => round(Math.sin(radians))
