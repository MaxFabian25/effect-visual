import type { SimulationBlock } from "../schema/scenes.js"
import { sceneExtent } from "../schema/scenes.js"

type Body = SimulationBlock["bodies"][number]
type Vector = Extract<Body, { position: unknown }>["position"]
interface Camera {
  readonly time: number
  readonly rotation: number
  readonly tilt: number
}

const radians = (degrees: number) => ((degrees % 360) * Math.PI) / 180
const turn = Math.PI * 2

const orbitPoint = (radius: number, inclination: number, angle: number) => ({
  x: radius * Math.cos(angle),
  y: radius * Math.sin(angle) * Math.sin(inclination),
  z: radius * Math.sin(angle) * Math.cos(inclination)
})

const positionAt = (body: Body, time: number): Vector => {
  if ("period" in body) {
    const angle =
      radians(body.phase ?? 0) + ((time % body.period) / body.period) * turn
    return orbitPoint(body.orbit, radians(body.inclination ?? 0), angle)
  }
  if (!("position" in body)) return { x: 0, y: 0, z: 0 }
  const at = (axis: keyof Vector) =>
    body.position[axis] +
    body.velocity[axis] * time +
    ((body.acceleration?.[axis] ?? 0) * time * time) / 2
  return { x: at("x"), y: at("y"), z: at("z") }
}

const arcExtent = (a: number, b: number, c: number) => {
  const t = (a - b) / (a - 2 * b + c)
  const peak =
    t > 0 && t < 1 ? (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c : a
  return { min: Math.min(a, peak, c), max: Math.max(a, peak, c) }
}

export const projectScene = (
  { bodies, duration }: SimulationBlock,
  camera: Camera
) => {
  const yaw = radians(camera.rotation)
  const pitch = radians(camera.tilt)
  const scale = sceneExtent(bodies, duration)
  const rotate = (point: Vector) => {
    const x = point.x / scale
    const y = point.y / scale
    const z = point.z / scale
    const forward = x * Math.sin(yaw) + z * Math.cos(yaw)
    return {
      x: x * Math.cos(yaw) - z * Math.sin(yaw),
      y: forward * Math.sin(pitch) - y * Math.cos(pitch),
      depth: forward * Math.cos(pitch) + y * Math.sin(pitch)
    }
  }

  type ToPath = (point: ReturnType<typeof rotate>) => string
  const curves = bodies.map((body, index) => {
    if ("position" in body) {
      const start = rotate(body.position)
      const end = rotate(positionAt(body, duration))
      const control = rotate({
        x: body.position.x + (body.velocity.x * duration) / 2,
        y: body.position.y + (body.velocity.y * duration) / 2,
        z: body.position.z + (body.velocity.z * duration) / 2
      })
      return {
        body,
        index,
        path: (pair: ToPath) =>
          `M${pair(start)} Q${pair(control)} ${pair(end)}`,
        x: arcExtent(start.x, control.x, end.x),
        y: arcExtent(start.y, control.y, end.y)
      }
    }
    const inclination = radians("period" in body ? (body.inclination ?? 0) : 0)
    const point = (angle: number) =>
      rotate(orbitPoint(body.orbit, inclination, angle))
    const u = point(0)
    const v = point(Math.PI / 2)
    const x = Math.hypot(u.x, v.x)
    const y = Math.hypot(u.y, v.y)
    return {
      body,
      index,
      x: { min: -x, max: x },
      y: { min: -y, max: y },
      path: (pair: ToPath) => {
        if (body.orbit === 0) return ""
        const samples = Array.from({ length: 72 }, (_, i) =>
          pair(point((i * turn) / 72))
        )
        return `M${samples.join(" L")}Z`
      }
    }
  })

  const bounds = (axis: "x" | "y") => {
    let min = Infinity
    let max = -Infinity
    for (const curve of curves) {
      const radius = curve.body.radius / scale
      min = Math.min(min, curve[axis].min - radius)
      max = Math.max(max, curve[axis].max + radius)
    }
    return { middle: (min + max) / 2, size: max - min }
  }
  const horizontal = bounds("x")
  const vertical = bounds("y")
  const unitsPerPixel = Math.max(
    horizontal.size / 440,
    vertical.size / 280,
    Number.MIN_VALUE
  )
  const project = ({ x, y }: { readonly x: number; readonly y: number }) => ({
    x: 240 + (x - horizontal.middle) / unitsPerPixel,
    y: 160 + (y - vertical.middle) / unitsPerPixel
  })
  const pair = (point: ReturnType<typeof rotate>) => {
    const { x, y } = project(point)
    return `${String(x)} ${String(y)}`
  }
  return curves
    .map(({ body, index, path }) => {
      const position = positionAt(body, camera.time)
      const current = rotate(position)
      return {
        index,
        label: body.label,
        path: path(pair),
        position,
        depth: current.depth,
        radius: body.radius / scale / unitsPerPixel,
        ...project(current)
      }
    })
    .sort((a, b) => a.depth - b.depth)
}
