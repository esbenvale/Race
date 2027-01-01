import { describe, expect, it } from "vitest";
import { CONTRIBUTORS } from "../src/ui/Credits";
import { UI } from "../src/ui/UI";
import { loadSave } from "../src/core/config";

describe("contributor credits", () => {
  it("formally acknowledges Vaelric's testing and suggestions", () => {
    expect(CONTRIBUTORS).toContainEqual({
      name: "Vaelric",
      contribution: "Game Testing and Suggestions",
    });
  });
  it("renders the contributor list, active navigation and separate asset licenses", () => {
    const ui = Object.create(UI.prototype) as UI;
    ui.root = { innerHTML: "", className: "" } as HTMLDivElement;
    ui.render("credits", loadSave(), 0, "Practice");
    expect(ui.screen).toBe("credits");
    expect(ui.root.className).toBe("credits");
    for (const contributor of CONTRIBUTORS) {
      expect(ui.root.innerHTML).toContain(`<dt>${contributor.name}</dt>`);
      expect(ui.root.innerHTML).toContain(
        `<dd>${contributor.contribution}</dd>`,
      );
    }
    expect(ui.root.innerHTML).toContain('aria-current="page"');
    expect(ui.root.innerHTML).toContain('data-action="close-overlay"');
    expect(ui.root.innerHTML).toContain(
      "Third-party visual assets and licenses",
    );
  });
});
