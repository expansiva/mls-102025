/// <mls fileReference="_102025_/l2/collabMessagesTaskResultClamp.test.ts" enhancement="_blank"/>

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'collabMessagesChatMessage.ts'), 'utf8');

function method(name: string): string {
    const start = [`private async ${name}(`, `private ${name}(`]
        .map((marker) => source.indexOf(marker))
        .filter((index) => index >= 0)
        .sort((a, b) => a - b)[0] ?? -1;
    assert.notEqual(start, -1, name);
    const next = source.indexOf('\n    private ', start + 1);
    return source.slice(start, next === -1 ? source.length : next);
}

test('done task result is clamped and has its own see-more button', () => {
    const render = method('renderMessageResultByLanguage');
    const failed = render.slice(0, render.indexOf("taskStatus !== 'done'"));
    assert.match(failed, /errorText\.slice\(0, 100\)/);
    assert.match(failed, /showFullTaskError/);
    assert.doesNotMatch(failed, /task-result/);

    const done = render.slice(render.indexOf("taskStatus !== 'done'"));
    for (const mode of ['none', 'icon', 'text', 'iconText', 'trace']) {
        assert.match(done, /renderClampedTaskResult\(/);
        if (mode === 'none') assert.match(done, /mode === 'none'/);
    }
    assert.equal(done.split('renderClampedTaskResult(').length - 1, 5);

    const clamp = method('resultClampClass');
    assert.match(clamp, /task-result/);
    assert.match(clamp, /clamped/);
    assert.match(clamp, /has-more/);
    assert.match(clamp, /showFullResult/);

    const button = method('renderResultSeeMoreButton');
    assert.match(button, /resultOverflows/);
    assert.match(button, /showFullResult/);
    assert.match(button, /message-see-more/);
    assert.match(button, /seeMore/);
    assert.match(button, /seeLess/);
});

test('content and result measure and toggle separate state', () => {
    const watch = method('watchClamped');
    assert.match(watch, /\.message-content\.task-result\.clamped/);
    assert.match(watch, /\.message-content\.clamped:not\(\.task-result\)/);
    assert.match(method('measureClamped'), /resultOverflows/);
    assert.match(method('measureClamped'), /contentOverflows/);

    const contentClick = method('onSeeMoreClick');
    const resultClick = method('onResultSeeMoreClick');
    assert.match(contentClick, /showFullContent/);
    assert.doesNotMatch(contentClick, /showFullResult/);
    assert.match(resultClick, /showFullResult/);
    assert.doesNotMatch(resultClick, /showFullContent/);
    assert.match(contentClick, /openContentInDetails/);
    assert.match(resultClick, /openContentInDetails/);
});
