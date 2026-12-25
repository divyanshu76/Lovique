/** The days a calendar shows, and the ones its arrows go to. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, weekday, weeksOf, within } from "@/lib/calendar";

test("days and months go on over the ends of years, and February is what it is", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(addMonths("2026-12-25", 1), "2027-01-25");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2027-03-31", -1), "2027-02-28");
  assert.equal(addMonths("2027-01-15", -1), "2026-12-15");
  assert.equal(within("2026-12-01", "2026-12-25", "2027-12-26"), "2026-12-25");
  assert.equal(within("2028-12-01", "2026-12-25", "2027-12-26"), "2027-12-26");
});

test("every month is all there, once, under the right days of the week", () => {
  for (let day = "2026-01-01"; day < "2031-01-01"; day = addMonths(day, 1)) {
    const weeks = weeksOf(day);
    const days = weeks.flat().filter((d) => d !== null);
    assert.equal(weeks.length, 6);
    assert.equal(days[0], day);
    assert.equal(addDays(days.at(-1)!, 1), addMonths(day, 1));
    assert.equal(days.length, new Set(days).size);
    for (const week of weeks) week.forEach((d, i) => assert.ok(d === null || weekday(d) === i));
  }
  assert.equal(weekday("2026-12-25"), 4, "a Friday");
});
