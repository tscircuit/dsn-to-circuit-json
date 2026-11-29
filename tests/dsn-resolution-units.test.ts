import { expect, test } from "bun:test"
import { convertDsnToCircuitJson } from "../lib/dsn-to-circuit-json/DsnToCircuitJsonConverter"

test("scales DSN coordinates according to resolution unit (mm and mil)", () => {
  const mmDsn = `(pcb test_mm
    (parser (string_quote ") (host_cad KiCad))
    (resolution mm 1000)
    (unit mm)
    (structure
      (layer F.Cu (type signal) (property (index 0)))
      (layer B.Cu (type signal) (property (index 1)))
      (boundary (path pcb 0 0 0 20 0 20 10 0 10 0 0))
    )
    (placement
      (component PKG1
        (place U1 15 5 front 0)
      )
    )
    (library
      (image PKG1
        (pin Pad1 1 0 0)
      )
      (padstack Pad1
        (shape (circle F.Cu 1.2))
      )
    )
    (network)
  )`

  const mmElements = convertDsnToCircuitJson(mmDsn)
  const mmBoard = mmElements.find((element) => element.type === "pcb_board")
  const mmComponent = mmElements.find(
    (element) => element.type === "pcb_component",
  )
  expect(mmBoard?.outline).toBeDefined()
  const xs = (mmBoard?.outline ?? []).map((point) => point.x)
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20, 6)
  expect(mmComponent?.center.x).toBeCloseTo(5, 6)
  expect(mmComponent?.center.y).toBeCloseTo(0, 6)

  const milDsn = mmDsn
    .replace("(resolution mm 1000)", "(resolution mil 10)")
    .replace("(unit mm)", "(unit mil)")
    .replace("0 0 20 0 20 10 0 10 0 0", "0 0 1000 0 1000 500 0 500 0 0")
  const milElements = convertDsnToCircuitJson(milDsn)
  const milBoard = milElements.find((element) => element.type === "pcb_board")
  const milXs = (milBoard?.outline ?? []).map((point) => point.x)
  expect(Math.max(...milXs) - Math.min(...milXs)).toBeCloseTo(25.4, 6)
})
