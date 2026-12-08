import assert from 'assert';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { parse } from '../src/opentype.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const font = parse(readFileSync(join(here, 'fonts', 'TestItalicSwitch.ttf')));

// Proofing harness used by the recipe card lab: size 1000, one Path per
// shaped glyph ("笔"), with each path's left/top(bottom-min)/right/bottom
// bounding box copied in output coordinates, and the whole-line advance
// width from getAdvanceWidth.
const SIZE = 1000;
const round1 = value => Math.round(value * 10) / 10;

function proofStrokes(text, options) {
    const paths = font.getPaths(text, 0, 0, SIZE, options);
    return paths
        .filter(path => path.commands.length > 0)
        .map((path) => {
            const box = path.getBoundingBox();
            return [round1(box.x1), round1(box.y1), round1(box.x2), round1(box.y2)];
        });
}

function proofWidth(text, options) {
    return round1(font.getAdvanceWidth(text, SIZE, options));
}

function assertFrames(actual, expected, label) {
    assert.strictEqual(actual.length, expected.length, `${label}: stroke count`);
    for (let i = 0; i < expected.length; i += 1) {
        for (let j = 0; j < 4; j += 1) {
            assert.ok(
                Math.abs(actual[i][j] - expected[i][j]) <= 0.05,
                `${label} stroke ${i} box[${j}]: ${actual[i][j]} != ${expected[i][j]}`
            );
        }
    }
}

const frame = (x1, y1, x2, y2) => [x1, y1, x2, y2];
const fracOn = { features: { frac: true } };
const ligaOff = { features: { liga: false } };

describe('Batter recipe card (TestItalicSwitch)', function () {
    describe('default shaping (no features option)', function () {
        it('keeps 1/2 as three strokes with width 1530', function () {
            assertFrames(proofStrokes('1/2'), [
                frame(114, -708, 358, 0),
                frame(585, -726, 945, 18),
                frame(1001, -726, 1454, 0)
            ], '1/2');
            assert.strictEqual(proofWidth('1/2'), 1530);
        });

        it('merges fi into one ligature stroke with frame and width 544', function () {
            assertFrames(proofStrokes('fi'), [frame(12, -768, 467, 0)], 'fi');
            assert.strictEqual(proofWidth('fi'), 544);
        });

        it('merges fl into one ligature stroke with frame and width 544', function () {
            assertFrames(proofStrokes('fl'), [frame(12, -768, 452, 0)], 'fl');
            assert.strictEqual(proofWidth('fl'), 544);
        });

        it('shapes first as four strokes with width 1665', function () {
            assertFrames(proofStrokes('first'), [
                frame(12, -768, 467, 0),
                frame(630, -480, 896, 0),
                frame(942, -480, 1303, 12),
                frame(1352, -600, 1649, 6)
            ], 'first');
            assert.strictEqual(proofWidth('first'), 1665);
        });

        it('keeps Hello as five strokes with width 2405', function () {
            assertFrames(proofStrokes('Hello'), [
                frame(94, -708, 624, 0),
                frame(774, -480, 1234, 12),
                frame(1382, -756, 1450, 0),
                frame(1634, -756, 1702, 0),
                frame(1850, -480, 2349, 12)
            ], 'Hello');
            assert.strictEqual(proofWidth('Hello'), 2405);
        });

        it('keeps 3/4 as three strokes with width 1530', function () {
            assertFrames(proofStrokes('3/4'), [
                frame(49, -726, 501, 18),
                frame(585, -726, 945, 18),
                frame(992, -708, 1490, 0)
            ], '3/4');
            assert.strictEqual(proofWidth('3/4'), 1530);
        });

        it('keeps 12 as two strokes with width 1160', function () {
            assertFrames(proofStrokes('12'), [
                frame(114, -708, 358, 0),
                frame(631, -726, 1084, 0)
            ], '12');
            assert.strictEqual(proofWidth('12'), 1160);
        });
    });

    describe('liga switched off', function () {
        it('splits fi back into f and i with width 545', function () {
            assertFrames(proofStrokes('fi', ligaOff), [
                frame(12, -768, 325, 0),
                frame(372, -696, 468, 0)
            ], 'fi liga=false');
            assert.strictEqual(proofWidth('fi', ligaOff), 545);
        });

        it('splits first back into five strokes with width 1666', function () {
            assertFrames(proofStrokes('first', ligaOff), [
                frame(12, -768, 325, 0),
                frame(372, -696, 468, 0),
                frame(631, -480, 897, 0),
                frame(943, -480, 1304, 12),
                frame(1353, -600, 1650, 6)
            ], 'first liga=false');
            assert.strictEqual(proofWidth('first', ligaOff), 1666);
        });
    });

    describe('frac switched on', function () {
        it('merges 1/2 into one fraction glyph with frame and width 840', function () {
            assertFrames(proofStrokes('1/2', fracOn), [frame(69, -739, 786, 31)], '1/2 frac');
            assert.strictEqual(proofWidth('1/2', fracOn), 840);
        });

        it('merges 1/4 into one fraction glyph with frame and width 840', function () {
            assertFrames(proofStrokes('1/4', fracOn), [frame(69, -739, 783, 31)], '1/4 frac');
            assert.strictEqual(proofWidth('1/4', fracOn), 840);
        });

        it('merges 0/0 into one fraction glyph with frame and width 833', function () {
            assertFrames(proofStrokes('0/0', fracOn), [frame(38, -739, 795, 31)], '0/0 frac');
            assert.strictEqual(proofWidth('0/0', fracOn), 833);
        });

        it('leaves 3/4 as three strokes with width 1530', function () {
            assertFrames(proofStrokes('3/4', fracOn), [
                frame(49, -726, 501, 18),
                frame(585, -726, 945, 18),
                frame(992, -708, 1490, 0)
            ], '3/4 frac');
            assert.strictEqual(proofWidth('3/4', fracOn), 1530);
        });

        it('leaves 12 as two strokes with width 1160', function () {
            assertFrames(proofStrokes('12', fracOn), [
                frame(114, -708, 358, 0),
                frame(631, -726, 1084, 0)
            ], '12 frac');
            assert.strictEqual(proofWidth('12', fracOn), 1160);
        });

        it('keeps the fi ligature in first while frac is on (four strokes, 1665)', function () {
            assertFrames(proofStrokes('first', fracOn), [
                frame(12, -768, 467, 0),
                frame(630, -480, 896, 0),
                frame(942, -480, 1303, 12),
                frame(1352, -600, 1649, 6)
            ], 'first frac');
            assert.strictEqual(proofWidth('first', fracOn), 1665);
        });

        it('merges an in-sentence fraction while spaces keep their positions (a 1/2 b, 2511)', function () {
            assertFrames(proofStrokes('a 1/2 b', fracOn), [
                frame(55, -480, 457, 12),
                frame(853, -739, 1570, 31),
                frame(1966, -756, 2455, 12)
            ], 'a 1/2 b frac');
            assert.strictEqual(proofWidth('a 1/2 b', fracOn), 2511);
        });

        it('shapes the four recipe-card rows', function () {
            assertFrames(proofStrokes('0/0', fracOn), [frame(38, -739, 795, 31)], 'card flour');
            assertFrames(proofStrokes('1/4', fracOn), [frame(69, -739, 783, 31)], 'card sugar');
            assertFrames(proofStrokes('1/2', fracOn), [frame(69, -739, 786, 31)], 'card butter');
            assertFrames(proofStrokes('first', fracOn), [
                frame(12, -768, 467, 0),
                frame(630, -480, 896, 0),
                frame(942, -480, 1303, 12),
                frame(1352, -600, 1649, 6)
            ], 'card title');
        });
    });

    describe('feature option forms', function () {
        it('supports the descriptor-array form for stringToGlyphIndexes', function () {
            const indexes = font.stringToGlyphIndexes('fi', {
                features: [{ script: 'latn', tags: ['liga'] }]
            });
            assert.deepStrictEqual(indexes, [96]);
        });

        it('allows frac and liga:false together', function () {
            assertFrames(proofStrokes('1/2', { features: { frac: true, liga: false } }),
                [frame(69, -739, 786, 31)], '1/2 frac+liga-off');
            assertFrames(proofStrokes('first', { features: { frac: true, liga: false } }), [
                frame(12, -768, 325, 0),
                frame(372, -696, 468, 0),
                frame(631, -480, 897, 0),
                frame(943, -480, 1304, 12),
                frame(1353, -600, 1650, 6)
            ], 'first frac+liga-off');
        });
    });
});
