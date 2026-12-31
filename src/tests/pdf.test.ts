import test from "ava";
import { inflateSync } from "node:zlib";

import { getPDF } from "../pdf.js";
import type { ImageOptions } from "../typing/types.js";

const URL = "https://example.com";
const MODULE = 9; // module size used by the PDF renderer
const FONT_SIZE = 5 * MODULE; // default label font size

/** Returns the page's drawing operators and a lookup of ExtGState name -> fill opacity. */
const readPDF = async (options: ImageOptions) => {
    const pdf = Buffer.from(await getPDF(URL, options));
    const raw = pdf.toString("latin1");
    const content = raw.indexOf("4 0 obj"); // the writer always allocates the content stream as object 4
    const start = raw.indexOf("stream\n", content) + "stream\n".length;
    const ops = inflateSync(new Uint8Array(pdf.subarray(start, raw.indexOf("\nendstream", start)))).toString("latin1");
    const opacityOf = (gsName: string) => {
        const ref = raw.match(new RegExp(`/${gsName.replace(".", "\\.")} (\\d+) 0 R`))![1];
        return Number(raw.match(new RegExp(`\\n${ref} 0 obj\\n<<.*? /ca ([\\d.]+)`))![1]);
    };
    return { ops, opacityOf };
};

/** Opacity in force when the first match of `drawing` is painted. */
const opacityAt = ({ ops, opacityOf }: Awaited<ReturnType<typeof readPDF>>, drawing: RegExp) => {
    // q saves the graphics state, Q restores it, gs changes the opacity
    const saved: number[] = [];
    let opacity = 1;
    for (const [op, gsName] of ops.slice(0, ops.search(drawing)).matchAll(/\bq\b|\bQ\b|\/(GS[\d.]+) gs\b/g)) {
        if (op === "q") saved.push(opacity);
        else if (op === "Q") opacity = saved.pop() ?? 1;
        else opacity = opacityOf(gsName);
    }
    return opacity;
};

test("PDF background keeps the opacity of bgColor", async (t) => {
    t.is(opacityAt(await readPDF({}), / re\n/), 1);
    t.is(opacityAt(await readPDF({ bgColor: "transparent" }), / re\n/), 0);
    t.is(opacityAt(await readPDF({ bgColor: "rgba(255, 0, 0, 0.5)" }), / re\n/), 0.5);
});

test("PDF background opacity does not leak into the modules", async (t) => {
    t.is(opacityAt(await readPDF({ bgColor: "transparent" }), / m\n/), 1);
});

test("PDF label keeps the opacity of labelBgColor", async (t) => {
    const { ops, opacityOf } = await readPDF({
        labelText: "SCAN ME",
        labelStyle: "box",
        labelBgColor: "rgba(0, 0, 0, 0.2)",
    });
    // The box is the last shape before the label text
    const box = ops.slice(ops.lastIndexOf("q\n", ops.indexOf("BT\n")));
    t.is(opacityOf(box.match(/\/(GS[\d.]+) gs/)![1]), 0.2);
});

test("PDF pill label is drawn in the strip below the code", async (t) => {
    const { ops } = await readPDF({ labelText: "SCAN ME", labelStyle: "pill" });
    // The pill is the last path before the label text
    const path = ops.slice(ops.lastIndexOf("1 0 0 -1 ", ops.indexOf("BT\n")), ops.indexOf("BT\n"));
    const originY = Number(path.match(/^1 0 0 -1 \S+ (\S+) cm/)![1]);
    const ys = [...path.matchAll(/(\S+) [mlc]$/gm)].map(([, y]) => originY - Number(y));

    const pillHeight = FONT_SIZE * 2.2;
    const stripHeight = pillHeight + FONT_SIZE * 0.6;
    const bottom = (stripHeight - pillHeight) / 2;
    t.true(Math.abs(Math.min(...ys) - bottom) < 0.01, `bottom edge at ${Math.min(...ys)}`);
    t.true(Math.abs(Math.max(...ys) - (bottom + pillHeight)) < 0.01, `top edge at ${Math.max(...ys)}`);
});
