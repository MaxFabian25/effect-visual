import type { MapBlock } from "../schema/scenes.js"

export const projectMap = ({
  places,
  outlines = []
}: Pick<MapBlock, "places" | "outlines">) => {
  const points = [...places, ...outlines.flat()]
  let south = places[0].latitude
  let north = south
  const longitudes = points
    .map(({ latitude, longitude }) => {
      south = Math.min(south, latitude)
      north = Math.max(north, latitude)
      return longitude
    })
    .sort((a, b) => a - b)

  let west = longitudes[0] ?? 0
  let east = longitudes.at(-1) ?? 0
  let gap = 360 + west - east
  let previous = west
  for (const longitude of longitudes) {
    if (longitude - previous > gap) {
      gap = longitude - previous
      west = longitude
      east = previous + 360
    }
    previous = longitude
  }
  const midLat = (south + north) / 2
  const midLon = (west + east) / 2
  const parallel =
    Math.abs(midLat) === 90 ? 0 : Math.cos((midLat * Math.PI) / 180)
  const scale =
    1 /
    Math.max(
      ((east - west) * parallel) / 520,
      (north - south) / 280,
      Number.EPSILON
    )
  const project = ({
    latitude,
    longitude
  }: Pick<MapBlock["places"][number], "latitude" | "longitude">) => ({
    x:
      300 +
      ((longitude < west ? longitude + 360 : longitude) - midLon) *
        parallel *
        scale,
    y: 180 - (latitude - midLat) * scale
  })
  return {
    places: places.map(project),
    outlines: outlines.map((ring) => ring.map(project))
  }
}
