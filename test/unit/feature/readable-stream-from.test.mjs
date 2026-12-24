import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { check, install } from 'web-streams-polyfill/feature/readable-stream-from';

/**
 * Creates a subclass of Node's ReadableStream with the given static from() method,
 * so the tests don't change the global class.
 */
function createClasses(from) {
  class TestReadableStream extends ReadableStream {}
  if (from !== undefined) {
    Object.defineProperty(TestReadableStream, 'from', { value: from, writable: true, enumerable: true, configurable: true });
  }
  return { ReadableStream: TestReadableStream };
}

async function readAll(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return chunks;
}

describe('readable-stream-from feature', () => {
  it('reuses an existing from() that accepts strings', async () => {
    const calls = [];
    const classes = createClasses(function (iterable) {
      calls.push([this, iterable]);
      return new classes.ReadableStream({
        start(c) {
          c.enqueue('from existing');
          c.close();
        }
      });
    });
    assert.equal(check(classes), false);
    assert.equal(install(classes), true);
    assert.equal(check(classes), true);

    calls.length = 0;
    for (const value of ['abc', 1, null, undefined]) {
      assert.throws(() => classes.ReadableStream.from(value), TypeError);
    }
    assert.equal(calls.length, 0);

    const iterable = ['a'];
    const stream = classes.ReadableStream.from(iterable);
    assert.deepEqual(await readAll(stream), ['from existing']);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], classes.ReadableStream);
    assert.equal(calls[0][1], iterable);

    assert.equal(classes.ReadableStream.from.name, 'from');
    assert.equal(classes.ReadableStream.from.length, 1);
    assert.equal(install(classes), false);
  });

  it('does not reuse a from() that returns instances of another class', async () => {
    // This inherits Node's own from(), which returns a plain ReadableStream.
    const classes = createClasses();
    install(classes);
    assert.equal(check(classes), true);
    const stream = classes.ReadableStream.from(['a', 'b']);
    assert.ok(stream instanceof classes.ReadableStream);
    assert.deepEqual(await readAll(stream), ['a', 'b']);
  });

  it('does not reuse a from() that rejects function iterators', async () => {
    const classes = createClasses((iterable) => {
      if (typeof iterable !== 'string' && typeof iterable[Symbol.iterator]() !== 'object') {
        throw new TypeError('The iterator method must return an object');
      }
      return new classes.ReadableStream();
    });
    assert.equal(install(classes), true);
    const iterator = Object.assign(() => {}, { next: () => ({ done: true, value: undefined }) });
    const stream = classes.ReadableStream.from({ [Symbol.iterator]: () => iterator });
    assert.deepEqual(await readAll(stream), []);
  });
});
