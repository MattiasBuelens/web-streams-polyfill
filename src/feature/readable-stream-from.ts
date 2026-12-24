import { ReadableStreamFromSource, type FromSourceControllerOps } from '../lib/readable-stream/from-source.ts';
import { reflectCall } from '../lib/helpers/webidl.ts';
import { assertObject } from '../lib/validators/basic.ts';
import { defineMethod, getGlobals, type StreamClasses } from './types.ts';

/**
 * Adds `ReadableStream.from(asyncIterable)`.
 *
 * @public
 */
export const name = 'readable-stream-from';

/**
 * Checks whether `ReadableStream.from()` exists, and rejects non-objects such as strings
 * (as the argument is now an IDL `async_sequence`).
 *
 * @public
 */
export function check(classes: StreamClasses = getGlobals()): boolean {
  const ReadableStream = classes.ReadableStream;
  if (typeof ReadableStream?.from !== 'function') {
    return false;
  }
  try {
    ReadableStream.from('a');
  } catch (e) {
    return e instanceof TypeError;
  }
  return false;
}

/**
 * Installs `ReadableStream.from()` if {@link check} fails.
 * Returns `true` if it was installed.
 *
 * If there is a native `from()` that only fails to reject non-objects, it's still used for everything else.
 *
 * @public
 */
export function install(classes: StreamClasses = getGlobals()): boolean {
  if (check(classes)) {
    return false;
  }
  const ReadableStream = classes.ReadableStream;
  if (typeof ReadableStream !== 'function') {
    throw new TypeError('ReadableStream is not available');
  }

  const nativeFrom = ReadableStream.from;
  if (canReuseFrom(ReadableStream)) {
    const { from } = {
      from(asyncIterable: unknown): ReadableStream {
        assertObject(asyncIterable, 'First parameter');
        return reflectCall(nativeFrom, ReadableStream, [asyncIterable]);
      }
    };
    defineMethod(ReadableStream, 'from', from);
    return true;
  }

  const controllerOps: FromSourceControllerOps<ReadableStreamDefaultController> = {
    enqueue: (controller, chunk) => controller.enqueue(chunk),
    close: controller => controller.close()
  };

  const { from } = {
    from(asyncIterable: unknown): ReadableStream {
      assertObject(asyncIterable, 'First parameter');
      const source = ReadableStreamFromSource(asyncIterable as AsyncIterable<unknown>, controllerOps);
      // Use objects without a prototype, so the dictionary conversions don't see inherited properties.
      const underlyingSource = Object.create(null);
      underlyingSource.pull = (controller: ReadableStreamDefaultController) => source.pull(controller);
      underlyingSource.cancel = (reason: any) => source.cancel(reason);
      const strategy = Object.create(null);
      strategy.highWaterMark = 0;
      return new ReadableStream(underlyingSource, strategy);
    }
  };
  defineMethod(ReadableStream, 'from', from);
  return true;
}

/**
 * Checks whether the existing `ReadableStream.from()` works for objects, and creates instances of this class.
 * (A subclass inherits the native `from()`, but that one doesn't create instances of the subclass.)
 *
 * Node.js 22 doesn't accept an iterator that is a function, so this uses one to check that too.
 */
function canReuseFrom(ReadableStream: any): boolean {
  if (typeof ReadableStream.from !== 'function') {
    return false;
  }
  const iterator = Object.assign(() => {}, { next: () => ({ done: true, value: undefined }) });
  try {
    return ReadableStream.from({ [Symbol.iterator]: () => iterator }) instanceof ReadableStream;
  } catch {
    return false;
  }
}
