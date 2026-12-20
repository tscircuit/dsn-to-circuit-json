import { describe, expect, test } from "bun:test"
import { cju } from "@tscircuit/circuit-json-util"
import { parseSpectraDsn, parseSpectraSes } from "dsnts"
import { scale } from "transformation-matrix"
import { CollectTracesStage } from "../lib/dsn-to-circuit-json/stages/CollectTracesStage"
import { getPadShape } from "../lib/PcbStitchPipelineSolver/utils/getPadShape"
import { CollectSesRoutesStage } from "../lib/ses-to-circuit-json/stages/CollectSesRoutesStage"
import { InitializeSesContextStage } from "../lib/ses-to-circuit-json/stages/InitializeSesContextStage"

describe("getPadShape polygon aperture_width and off-center rect handling", () => {
  test("parses numeric-layer DSN polygons without throwing and preserves off-center rect offsets", () => {
    const dsn = parseSpectraDsn(`
      (pcb test.dsn
        (library
          (padstack p_poly
            (shape (polygon 1 0.01 3.5 2.5 3.5 -2.5 -3.5 -2.5 -3.5 2.5))
          )
          (padstack p_rect
            (shape (rect F.Cu 2 0 6 4))
          )
        )
      )
    `)
    const polyPadstack = dsn.library!.padstacks.find(
      (p) => p.padstackId === "p_poly",
    )!
    const polyShape = getPadShape({
      padstack: polyPadstack,
      pin: { x: 10, y: 20, rotation: 0 } as any,
      placementComponent: {
        places: [{ x: 0, y: 0, rotation: 0 }],
      } as any,
    } as any)

    expect(polyShape.type).toBe("polygon")
    if (polyShape.type === "polygon") {
      expect(polyShape.shape.box.xmin).toBeCloseTo(6.5, 4)
      expect(polyShape.shape.box.xmax).toBeCloseTo(13.5, 4)
      expect(polyShape.shape.box.ymin).toBeCloseTo(17.5, 4)
      expect(polyShape.shape.box.ymax).toBeCloseTo(22.5, 4)
    }

    const rectPadstack = dsn.library!.padstacks.find(
      (p) => p.padstackId === "p_rect",
    )!
    const rectShape = getPadShape({
      padstack: rectPadstack,
      pin: { x: 0, y: 0, rotation: 0 } as any,
      placementComponent: {
        places: [{ x: 10, y: 20, rotation: 0 }],
      } as any,
    } as any)
    expect(rectShape.type).toBe("box")
    if (rectShape.type === "box") {
      // Rect [2..6, 0..4] shifted by component (10, 20) -> [12..16, 20..24]
      expect(rectShape.shape.xmin).toBeCloseTo(12, 4)
      expect(rectShape.shape.xmax).toBeCloseTo(16, 4)
      expect(rectShape.shape.ymin).toBeCloseTo(20, 4)
      expect(rectShape.shape.ymax).toBeCloseTo(24, 4)
    }
  })
})

describe("CollectSesRoutesStage padstack via diameter lookup", () => {
  test("uses padstackIdToViaShape diameter populated by InitializeSesContextStage", () => {
    const ses = parseSpectraSes(`
      (session test.ses
        (base_design test.dsn)
        (routes
          (resolution mm 100)
          (library_out
            (padstack via_big
              (shape (circle 1 120 0 0))
            )
          )
          (network_out
            (net NET1
              (via via_big 1000 2000)
            )
          )
        )
      )
    `)
    const ctx: any = {
      ses,
      dsn: {} as any,
      db: cju([]),
    }
    new InitializeSesContextStage(ctx).runUntilFinished()
    new CollectSesRoutesStage(ctx).runUntilFinished()

    const vias = ctx.db.toArray().filter((el: any) => el.type === "pcb_via")
    expect(vias).toHaveLength(1)
    // 120 / 100 mm = 1.2 mm outer diameter, 0.6 mm hole diameter
    expect(vias[0].outer_diameter).toBeCloseTo(1.2, 4)
    expect(vias[0].hole_diameter).toBeCloseTo(0.6, 4)
  })
})

describe("CollectTracesStage polyline_path endpoints", () => {
  test("preserves start and end endpoints for 2-segment L-shaped polyline_path traces", () => {
    const ctx: any = {
      specctraDsn: {
        wiring: {
          vias: [],
          wires: [
            {
              net: "SIG1",
              polyline_path: {
                layer: "F.Cu",
                width: 200,
                coordinates: [0, 0, 10000, 0, 10000, 0, 10000, 5000],
              },
            },
          ],
        },
      },
      dsnToCircuitJsonTransformMatrix: scale(0.001, 0.001),
      db: cju([]),
    }

    new CollectTracesStage(ctx).runUntilFinished()
    const traces = ctx.db.toArray().filter((el: any) => el.type === "pcb_trace")
    expect(traces).toHaveLength(1)
    expect(traces[0].route.map((p: any) => [p.x, p.y])).toEqual([
      [0, 0],
      [10, 0],
      [10, 5],
    ])
  })
})
