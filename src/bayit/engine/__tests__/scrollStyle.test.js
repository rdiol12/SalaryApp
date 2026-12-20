import { scrollProps } from "../react/scrollStyle.js";

describe("a ScrollView's padding goes around its content", () => {
  test("padding moves from the style to the content, and the app's own content padding wins", () => {
    const out = scrollProps({
      style: [{ flex: 1, backgroundColor: "#fff", padding: 16 }, { paddingTop: 4 }],
      contentContainerStyle: { paddingBottom: 90, gap: 8 },
    });
    expect(out.style).toEqual({ flex: 1, backgroundColor: "#fff" });
    expect(out.contentContainerStyle).toEqual({ padding: 16, paddingTop: 4, paddingBottom: 90, gap: 8 });
  });
  test("a list that scrolls up and down can't be dragged sideways", () => {
    const out = scrollProps({ style: { flex: 1 } });
    expect(out).toMatchObject({ directionalLockEnabled: true, alwaysBounceHorizontal: false });
    expect(out.contentContainerStyle).toBeUndefined();
    expect(scrollProps({ horizontal: true }).directionalLockEnabled).toBeUndefined();
  });
});
