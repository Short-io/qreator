import test from "ava";

import { getSVG } from "../svg.js";

const decoder = new TextDecoder();

test("a label font family cannot break out of its SVG attribute", (t) => {
    const svg = decoder.decode(
        getSVG("https://example.com", {
            labelText: "SCAN ME",
            labelFontFamily: `x" onload="alert(1)"/><script>alert(2)</script><text font-family="`,
        }),
    );

    t.false(svg.includes('onload="'), svg);
    t.false(svg.includes("<script>"), svg);
    t.true(
        svg.includes(
            'font-family="x&quot; onload=&quot;alert(1)&quot;/&gt;&lt;script&gt;alert(2)&lt;/script&gt;&lt;text font-family=&quot;"',
        ),
        svg,
    );
});

test("an ordinary label font family renders unchanged", (t) => {
    const svg = decoder.decode(
        getSVG("https://example.com", { labelText: "SCAN ME", labelFontFamily: "Open Sans, sans-serif" }),
    );

    t.true(svg.includes('font-family="Open Sans, sans-serif"'), svg);
});
