import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import React from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";

// Decorative icons inside primitives and composed UI must carry
// aria-hidden="true" so screen readers don't announce empty glyph names.
// Only primitives actually used by the application are covered here;
// application-level icon coverage lives in decorativeIcons.app.test.tsx.
describe("Decorative icons — aria-hidden coverage", () => {
  it("DropdownMenu sub-trigger chevron and item indicators are aria-hidden", () => {
    const { baseElement } = render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <DropdownMenuSub open>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent />
          </DropdownMenuSub>
          <DropdownMenuCheckboxItem checked>Flag</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="a">
            <DropdownMenuRadioItem value="a">Choice</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
    const svgs = baseElement.querySelectorAll("svg");
    expect(svgs.length).toBeGreaterThanOrEqual(3);
    svgs.forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
  });
});
