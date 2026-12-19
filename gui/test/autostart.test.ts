import { describe, expect, it } from "vitest"
import autostartPlugin, { setupAutostart } from "../../autostart/index"

describe("local autostart plugin", () => {
  it("keeps the default plugin object wired to the exported setup", () => {
    expect(autostartPlugin.id).toBe("opencode-discord-status-autostart")
    expect(autostartPlugin.setup).toBe(setupAutostart)
  })
})
