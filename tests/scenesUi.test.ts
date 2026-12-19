import { expect, test } from "vite-plus/test"
import { Effect, Schema } from "effect"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import illustration from "../examples/illustration.json" with { type: "json" }
import flow from "../examples/flow.json" with { type: "json" }
import map from "../examples/map.json" with { type: "json" }
import simulation from "../examples/simulation.json" with { type: "json" }
import {
  FlowBlockSchema,
  IllustrationBlockSchema,
  MapBlockSchema,
  SimulationBlockSchema
} from "../src/schema/scenes.js"
import { projectScene } from "../src/core/simulation.js"
import { projectMap } from "../src/core/mapProjection.js"
import { layoutFlow } from "../src/core/flow.js"
import { FlowView } from "../src/ui/FlowView.js"
import { MapView } from "../src/ui/MapView.js"
import { SimulationView } from "../src/ui/SimulationView.js"
import { IllustrationView } from "../src/ui/IllustrationView.js"

const button = (name: string) => HtmlLocator.role("button", { name })

const throws = Schema.decodeUnknownSync(SimulationBlockSchema, {
  onExcessProperty: "error"
})(simulation.blocks[0])

test("the 3D camera changes what is in front, not the physical positions at the apex", () => {
  const front = projectScene(throws, { time: 1, rotation: 0, tilt: 0 })
  expect(front.map(({ position }) => position)).toEqual([
    { x: 8, y: 5, z: 0 },
    { x: 3, y: 5, z: 4 }
  ])
  expect(front[0]?.y).toBe(front[1]?.y)
  expect(front[0]?.index).toBe(0)
  const back = projectScene(throws, { time: 1, rotation: 180, tilt: 15 })
  expect(back[0]?.index).toBe(1)
  expect(back[0]?.position).toEqual({ x: 3, y: 5, z: 4 })
  expect(back[0]?.y).not.toBe(back[1]?.y)
})

test("the camera fits the whole arc including a turning point between endpoints", () => {
  const block = SimulationBlockSchema.make({
    title: "Lob",
    ariaLabel: "An asymmetric arc",
    duration: 3,
    timeUnit: "s",
    bodies: [
      {
        label: "Ball",
        radius: 1,
        position: { x: 0, y: 0, z: 0 },
        velocity: { x: 0, y: 100, z: 0 },
        acceleration: { x: 0, y: -100, z: 0 }
      }
    ]
  })
  for (const [time, height] of [
    [0, 0],
    [1, 50],
    [3, -150]
  ] as const) {
    const [ball] = projectScene(block, { time, rotation: 0, tilt: 0 })
    if (!ball) throw new Error("Missing ball")
    expect(ball.y - ball.radius).toBeGreaterThan(0)
    expect(ball.y + ball.radius).toBeLessThan(320)
    expect(ball.position.y).toBe(height)
  }
})

test("an inclined orbit advances by a quarter turn, then returns to its starting point", () => {
  const orbit = SimulationBlockSchema.make({
    title: "Orbit",
    ariaLabel: "Orbit",
    duration: 4,
    timeUnit: "s",
    bodies: [
      { label: "Probe", radius: 0.1, orbit: 3, period: 4, inclination: 90 }
    ]
  })
  const at = (time: number) =>
    projectScene(orbit, { time, rotation: 0, tilt: 0 })[0]?.position
  expect(at(0)?.x).toBeCloseTo(3)
  expect(at(1)?.y).toBeCloseTo(3)
  expect(at(1)?.z).toBeCloseTo(0)
  expect(at(4)).toEqual(at(0))
})

test("large orbit coordinates do not overflow the camera fit", () => {
  const scene = SimulationBlockSchema.make({
    title: "Orbit",
    ariaLabel: "Orbit",
    duration: 1,
    timeUnit: "s",
    bodies: [{ label: "Probe", radius: 1e307, orbit: 1e308, period: 1 }]
  })
  const [probe] = projectScene(scene, { time: 0, rotation: 0, tilt: 0 })
  expect(probe?.radius).toBeCloseTo(20)
  expect(probe?.x).toBeCloseTo(440)
})

test("simulation playback starts on request, scrubbing pauses, and reset restores the camera", () => {
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(SimulationView, { block: throws })
    const time = HtmlLocator.role("slider", { name: "Time" })
    const tilt = HtmlLocator.role("slider", { name: "Tilt" })
    scene
      .expect(time)
      .toHaveValue("0")
      .click(button("Play"))
      .frame(16)
      .expect(button("Pause"))
      .toExist()
      .expect(Locator.text("0.004 s"))
      .toExist()
      .frame(64)
      .click(button("Pause"))
      .expect(time)
      .toHaveValue("0.02")
      .click(button("Play"))
      .type(time, "1")
      .expect(button("Play"))
      .toExist()
      .expect(Locator.text("x 8 · y 5 · z 0"))
      .toExist()
      .type(tilt, "70")
      .expect(tilt)
      .toHaveValue("70")
      .click(button("Reset"))
      .expect(time)
      .toHaveValue("0")
      .expect(tilt)
      .toHaveValue("0")
  }).pipe(Effect.scoped, Effect.runSync)
})

test("the projection keeps the date line together and fits coastlines and single points", () => {
  const place = { label: "A", detail: "Port", latitude: 0, longitude: 179 }
  const { places, outlines } = projectMap({
    places: [place, { ...place, latitude: 2, longitude: -179 }],
    outlines: [
      [
        { latitude: -1, longitude: 178 },
        { latitude: 3, longitude: 178 },
        { latitude: 3, longitude: -178 }
      ]
    ]
  })
  const [west, east] = places
  if (!west || !east) throw new Error("Missing marker")
  expect(west.x).toBeLessThan(east.x)
  expect(west.y).toBeGreaterThan(east.y)
  expect((east.x - west.x) / (west.y - east.y)).toBeCloseTo(1, 2)
  for (const point of [...places, ...outlines.flat()]) {
    expect(point.x).toBeGreaterThan(0)
    expect(point.x).toBeLessThan(600)
    expect(point.y).toBeGreaterThan(0)
    expect(point.y).toBeLessThan(360)
  }
  expect(projectMap({ places: [place] }).places).toEqual([{ x: 300, y: 180 }])
  const pole = { ...place, latitude: 90 }
  const pins = projectMap({ places: [pole, { ...pole, longitude: 0 }] }).places
  expect(pins[0]).toEqual(pins[1])
})

test("the map shows every explanation before selecting a pin or a list entry", () => {
  const block = Schema.decodeUnknownSync(MapBlockSchema, {
    onExcessProperty: "error"
  })(map.blocks[0])
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(MapView, { block })
    scene
      .expect(Locator.text("Unload the classroom kits after the crossing."))
      .toExist()
      .click(button("Locate School"))
      .expect(button("3. School"))
      .toHaveAttribute("aria-pressed", "true")
      .expect(Locator.text("Unload the classroom kits after the crossing."))
      .toExist()
      .click(button("2. Warehouse"))
      .expect(button("Locate Warehouse"))
      .toHaveAttribute("aria-pressed", "true")
      .expect(button("Locate School"))
      .toHaveAttribute("aria-pressed", "false")
      .expect(Locator.text("Unload the classroom kits after the crossing."))
      .toExist()
  }).pipe(Effect.scoped, Effect.runSync)
})

test("flow widths use one scale from source to destination, including tiny amounts", () => {
  const { bands, destinations, sources } = layoutFlow([
    { from: "A", to: "C", value: 3 },
    { from: "A", to: "D", value: 1 },
    { from: "B", to: "C", value: 0.0001 }
  ])
  expect(sources.map((node) => node.total)).toEqual([4, 0.0001])
  expect(destinations.map((node) => node.total)).toEqual([3.0001, 1])
  const [big, small, tiny] = bands
  if (!big || !small || !tiny) throw new Error("Missing band")
  expect(big.height / small.height).toBeCloseTo(3)
  expect(tiny.height / small.height).toBeCloseTo(0.0001, 8)
  expect(big.left + big.height).toBeCloseTo(small.left)
  expect(big.right + big.height).toBeCloseTo(tiny.right)
})

test("the selected flow identifies its two denominators without hiding other amounts", () => {
  const block = Schema.decodeUnknownSync(FlowBlockSchema, {
    onExcessProperty: "error"
  })(flow.blocks[0])
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(FlowView, { block })
    const link = button("App to Retry: 12 orders")
    scene
      .expect(Locator.text("100 orders in total"))
      .toExist()
      .click(link)
      .expect(link)
      .toHaveAttribute("aria-pressed", "true")
      .expect(Locator.text("12 of 40 from App · 12 of 18 to Retry"))
      .toExist()
      .expect(button("Web to Retry: 6 orders"))
      .toExist()
      .click(link)
      .expect(Locator.text("100 orders in total"))
      .toExist()
  }).pipe(Effect.scoped, Effect.runSync)
})

test("the illustration explains every object while selection marks one to copy", () => {
  const block = Schema.decodeUnknownSync(IllustrationBlockSchema, {
    onExcessProperty: "error"
  })(illustration.blocks[0])
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(IllustrationView, { block })
    scene
      .expect(
        Locator.text(
          "The page displays the stored row. Changing the page alone would not preserve the note."
        )
      )
      .toExist()
      .expect(Locator.text("note: null"))
      .toExist()
      .expect(button("1. Order editor"))
      .toHaveAttribute("aria-pressed", "true")
      .click(button("2. save.ts"))
      .expect(button("1. Order editor"))
      .toHaveAttribute("aria-pressed", "false")
      .expect(button("2. save.ts"))
      .toHaveAttribute("aria-pressed", "true")
      .expect(
        Locator.text(
          "The editor sends order 42 and the note ‘Call first’ to save.ts."
        )
      )
      .toExist()
      .expect(
        Locator.text(
          "The write call omits the note. The database never receives ‘Call first’."
        )
      )
      .toExist()
  }).pipe(Effect.scoped, Effect.runSync)
})
