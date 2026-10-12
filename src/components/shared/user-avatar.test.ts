import { describe, expect, it } from "vitest";
import { getInitials } from "./user-avatar";

describe("getInitials", () => {
  it("uses the first letter or digit of the first and last words", () => {
    expect(getInitials("Ada Lovelace")).toBe("AL");
    expect(getInitials("Ada (demo)")).toBe("AD");
    expect(getInitials("grace")).toBe("G");
    expect(getInitials("Élodie 2nd")).toBe("É2");
    expect(getInitials("  - !! ")).toBe("?");
    expect(getInitials("")).toBe("?");
  });
});
