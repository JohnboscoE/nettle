import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PreviewBanner } from "./PreviewBanner";
import { HowNetting } from "./HowNetting";
import { Rounds } from "./Rounds";
import { DeskSwitcher } from "./DeskSwitcher";
import { COPY } from "@/demo/sample";

describe("exact copy", () => {
  it("banner", () => {
    render(<PreviewBanner />);
    expect(screen.getByText(
      "Preview · sample data. The contracts are built and tested (80 tests); testnet deployment comes next, and then every number here is decrypted live.",
    )).toBeInTheDocument();
  });
  it("explainer", () => {
    render(<HowNetting />);
    expect(screen.getByText(
      "Netting: if A owes B $100, B owes C $100 and C owes A $100, nobody needs to move anything.",
    )).toBeInTheDocument();
    expect(COPY.explainer).toContain("nobody needs to move anything");
  });
  it("thesis", () => {
    render(<DeskSwitcher />);
    expect(screen.getByText(
      "These demo keys are public on purpose. Their secrecy is not what protects the nets — the on-chain access list is. Try it with your own wallet below.",
    )).toBeInTheDocument();
  });
});

describe("DeskSwitcher", () => {
  it("desk C shows its own net and four locked tiles, with no refusal", async () => {
    const user = userEvent.setup();
    const { container } = render(<DeskSwitcher />);
    await user.click(screen.getByRole("radio", { name: "C" }));
    expect(screen.getByText("You are owed $100,000")).toBeInTheDocument();
    const tiles = screen.getAllByTestId("locked-tile");
    expect(tiles).toHaveLength(4);
    expect(within(tiles[0]).getByText("Live check available after testnet deploy")).toBeInTheDocument();
    expect(screen.getByText("Desk C's key asks the Zama relayer to decrypt desk A's net")).toBeInTheDocument();
    expect(container.textContent!.toLowerCase()).not.toContain("refused");
  });
  it("round 1: B and C see the disagreement, A does not", async () => {
    const user = userEvent.setup();
    render(<DeskSwitcher />);
    await user.click(screen.getByRole("radio", { name: "Round 1" }));
    expect(screen.getByText("Your pairs matched")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "B" }));
    expect(screen.getByText("B→C disagreed")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "C" }));
    expect(screen.getByText("B→C disagreed")).toBeInTheDocument();
  });
});

describe("Rounds", () => {
  it("has no explorer links and explains the failed round", () => {
    const { container } = render(<Rounds />);
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.innerHTML).not.toContain("bscscan");
    expect(screen.getByText(/Books disagreed on one pair, so no net was ever computed and nothing moved\./)).toBeInTheDocument();
    expect(screen.getAllByText("tx hash appears after testnet deploy").length).toBeGreaterThan(5);
  });
});
