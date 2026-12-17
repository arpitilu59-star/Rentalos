import {expect,it} from "vitest";
import {googleReviewLink} from "../google-review-link";

it("accepts direct review links and hides an unset or unsafe destination", () => {
  const link="https://g.page/r/Example-Test123/review";
  expect(googleReviewLink(" "+link+" ")).toBe(link);
  expect(googleReviewLink("https://search.google.com/local/writereview?placeid=Example012")).toBeTruthy();
  for (const invalid of ["",null,42,"https://g.page.evil/r/Example123/review","https://g.page/r/../review",
    link+"?url=https://example.com", "javascript:alert(1)", "https://google.com/url",link+"#anything"]) {
    expect(googleReviewLink(invalid)).toBeNull();
  }
});
