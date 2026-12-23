import { hasOtherScheme } from "./otherScheme";

describe("hasOtherScheme", () => {
  it.each(["javascript://x%0aalert(1)", " JavaScript:alert(1)", "data:text/html,x", "mailto:a@example.org"])(
    "refuses %s",
    (url) => expect(hasOtherScheme(url)).toBe(true)
  );

  it.each(["https://example.org/a", "HTTP://example.org", "/", "#/runs/1", "/page?at=10:30"])(
    "accepts %s",
    (url) => expect(hasOtherScheme(url)).toBe(false)
  );
});
