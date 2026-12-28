# Keeping a window title and its detail together

In 0.116.5, a 620px window titled "Fixture Channel" can leave a large gap before its detail, "Feed". The reported gap is about 160px. The separator belongs beside the title. Giving the title two shares of the spare width pushes the separator away even when both strings already fit.

## Layout decision

When a visible detail follows the title, keep the title at its content width unless it needs to shrink. Place the separator and detail immediately after the title in reading order. Leave spare space after the pair. A 40% cap limits how much room the detail can absorb, so changing the title's growth alone could pull the window buttons away from their usual edge.

Preserve the existing separator setting and the 7ch minimum for the detail. Keep the current behavior when the detail is absent or hidden. A long title must still truncate, and a short detail must not push the title off the bar. The detail must not become part of the heading's accessible name.

Apply the 7ch minimum and 40% maximum along the line of text. A collapsed side dock runs the title down the strip. In 0.116.5 the minimum width made the detail box almost 59px wide inside a 30px strip, and the maximum width placed no limit on its height. Using `min-inline-size` and `max-inline-size` for the detail constrains its height in that layout and its width in a horizontal title bar.

## Acceptance checks

Compare the last painted title character with the start of the detail, including the separator. Measuring only the gap between the two element boxes misses the empty space inside a growing title. At 620px and again in a wider window, check that the distance stays at the intended spacing and that the trailing controls stay aligned. Test both writing directions.

Check a long title with a short detail, a short title with a long detail and a narrow window with both long. Compare truncation and control positions with 0.116.5. Add and clear a detail through `retitle`, try a custom separator, and check dragging from the spare title bar area.

The taskbar, dock tabs and stack rows share item styles. An icon-only rail must retain its tooltip. The full title and detail should remain available in the existing window menu.

## Narrow taskbar tabs

The window title takes priority over its detail in a taskbar tab. If the detail's minimum would leave no readable title, hide the detail and its separator together. Keep the attention count and state inside the tab. Its accessible name and tooltip retain the full title and detail. Restore the detail when the pair fits again. The taskbar's existing rules still govern when the whole label folds to a glyph.

Each time the taskbar fits its entries, it first restores the details for measurement. After the taskbar has allocated space, it hides a detail if the title is truncated and has less room than the detail's 7ch minimum. A short title that fits in less than 7ch can still show its detail. The taskbar measures all the titles before hiding any details so that one change cannot affect the next measurement.

At a 520px viewport, the test tab in 0.116.5 shows the detail "Feed" but leaves only 0px to 2px for the title "Solo". The text range can report the full width of "Solo" even when the tab clips every letter. Compare the rendered title box to the text it must show. Exercise the same content in a 150px tab, then widen the tab and check that the detail returns.

## Vertical title bars

Collapse a single side dock with a visible vertical title. Check the spacing down the strip and verify that the detail fits across it. The buttons must remain inside the strip at the trailing edge.

## Where the spare space goes

In the title bar, the detail grows up to its cap. An automatic inline end margin takes the remaining space and keeps the status and window buttons at the trailing edge. In Chromium at 620px, the distance from the end of the title text to the start of the detail box fell from 143px to 6px with the status visible. The separator has its own spaces inside that box. Dragging the empty area still moved the window.

Taskbar tabs, dock tabs and stack rows keep the attention count beside the detail. Applying the title bar rule to these items left 192px between the detail text and the count in a 560px stack panel. Instead, both text fields can shrink but neither grows, and the detail has no automatic margin. In a stack row, the container around the title, detail and count already fills the available width. It leaves the state and Close columns aligned across rows.

The regression test checks the distance from the detail text to the count in a 220px taskbar tab and a wide stack row. In the tab, the state icon should follow the count without overlap. In the stack, the test compares the state and Close columns across short and long rows.

With the revised item rules in Chromium, the gap between the detail text and count in the tab stayed at 22px. In the wide stack row it fell from 69px in 0.116.5 to 25px. The state and Close columns stayed in place.
