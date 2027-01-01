import { Duplex } from 'node:stream'

/** The part of the SDK's ExecStream this needs, so a test can hand in its own. */
export type BoxdExecStream = AsyncIterable<Uint8Array> & {
  readonly stderr: AsyncIterable<Uint8Array>
  write(data: Uint8Array): void
  end(): void
  close(): void
}

/** A command running on the machine as a plain two-way byte stream. */
export function duplexFromBoxdExec(exec: BoxdExecStream): Duplex {
  const reader = exec[Symbol.asyncIterator]()
  let errorOutput = ''
  void (async () => {
    for await (const chunk of exec.stderr) {
      errorOutput = `${errorOutput}${Buffer.from(chunk).toString('utf8')}`.slice(-2000)
    }
  })().catch(() => undefined)

  const stream = new Duplex({
    // Pull-based, so a slow reader on this Mac does not pile the machine's output up in memory.
    read() {
      reader.next().then(
        ({ value, done }) => {
          if (!done) {
            stream.push(value)
            return
          }
          if (errorOutput.trim() && stream.readableFlowing !== false) {
            console.warn('[sandbox-boxd] command channel closed:', errorOutput.trim())
          }
          stream.push(null)
        },
        (error: unknown) =>
          stream.destroy(error instanceof Error ? error : new Error(String(error)))
      )
    },
    write(chunk: Buffer, _encoding, callback) {
      exec.write(chunk)
      callback()
    },
    final(callback) {
      exec.end()
      callback()
    },
    destroy(error, callback) {
      exec.close()
      callback(error)
    }
  })
  return stream
}
