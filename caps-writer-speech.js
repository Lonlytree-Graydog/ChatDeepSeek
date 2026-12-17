import { randomUUID } from 'node:crypto'

const SAMPLE_RATE = 16_000
const BYTES_PER_PCM_SAMPLE = 2
const BYTES_PER_FLOAT_SAMPLE = 4
const MAX_SPEECH_SECONDS = 120
const DEFAULT_TIMEOUT_MS = 180_000
const SEGMENT_SECONDS = 60
const OVERLAP_SECONDS = 4

export class SpeechServiceError extends Error {
  constructor(code, message, status = 502) {
    super(message)
    this.name = 'SpeechServiceError'
    this.code = code
    this.status = status
  }
}

const isLoopbackHostname = (hostname) => {
  if (hostname === 'localhost' || hostname === '[::1]' || hostname === '::1') {
    return true
  }
  const octets = hostname.split('.').map(Number)
  return (
    octets.length === 4 &&
    octets.every((value) => Number.isInteger(value) && value >= 0 && value <= 255) &&
    octets[0] === 127
  )
}

/** CapsWriter 2.6 exposes an unauthenticated loopback WebSocket. */
export const normalizeCapsWriterUrl = (value) => {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new SpeechServiceError(
      'invalid_speech_service_url',
      'Enter a valid CapsWriter service address',
      400
    )
  }
  if (url.protocol !== 'ws:' || !isLoopbackHostname(url.hostname) || !url.port) {
    throw new SpeechServiceError(
      'invalid_speech_service_url',
      'Use a ws:// address on this computer with an explicit port',
      400
    )
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname)
  ) {
    throw new SpeechServiceError(
      'invalid_speech_service_url',
      'The CapsWriter service address cannot include credentials, a path, a query, or a fragment',
      400
    )
  }
  return `ws://${url.hostname === '::1' ? '[::1]' : url.hostname}:${url.port}`
}

const invalidAudio = (message) => new SpeechServiceError('speech_invalid_audio', message, 400)

const wavChunk = (bytes, offset, expected, message) => {
  if (bytes.toString('ascii', offset, offset + 4) !== expected) {
    throw invalidAudio(message)
  }
  const size = bytes.readUInt32LE(offset + 4)
  const dataStart = offset + 8
  const dataEnd = dataStart + size
  if (dataEnd > bytes.length) {
    throw invalidAudio(message)
  }
  return { data: bytes.subarray(dataStart, dataEnd), next: dataEnd + (size % 2) }
}

/**
 * Convert the recorder's canonical WAV into the float32 stream consumed by
 * CapsWriter 2.6. The service protocol does not describe either type or rate,
 * so validation and conversion stay inside this adapter.
 */
export const encodeCapsWriterAudio = (audio) => {
  if (!Buffer.isBuffer(audio) || audio.length < 12) {
    throw invalidAudio('The recording is not a WAV file')
  }
  if (audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') {
    throw invalidAudio('The recording is not a WAV file')
  }

  let format = null
  let samples = null
  let offset = 12
  while (offset + 8 <= audio.length) {
    const id = audio.toString('ascii', offset, offset + 4)
    if (id === 'fmt ') {
      const chunk = wavChunk(audio, offset, 'fmt ', 'The WAV format chunk is incomplete')
      if (chunk.data.length < 16) {
        throw invalidAudio('The WAV format chunk is incomplete')
      }
      format = {
        encoding: chunk.data.readUInt16LE(0),
        channels: chunk.data.readUInt16LE(2),
        sampleRate: chunk.data.readUInt32LE(4),
        bitsPerSample: chunk.data.readUInt16LE(14),
      }
      offset = chunk.next
      continue
    }
    if (id === 'data') {
      samples = wavChunk(audio, offset, 'data', 'The WAV audio data is incomplete').data
      break
    }
    const chunk = wavChunk(audio, offset, id, 'The WAV file contains an incomplete chunk')
    offset = chunk.next
  }

  if (
    !format ||
    format.encoding !== 1 ||
    format.channels !== 1 ||
    format.sampleRate !== SAMPLE_RATE ||
    format.bitsPerSample !== 16 ||
    !samples
  ) {
    throw invalidAudio('Only 16 kHz, mono, 16-bit PCM WAV recordings are supported')
  }
  if (samples.length === 0 || samples.length % BYTES_PER_PCM_SAMPLE !== 0) {
    throw invalidAudio('The recording does not contain valid audio samples')
  }

  const sampleCount = samples.length / BYTES_PER_PCM_SAMPLE
  if (sampleCount > MAX_SPEECH_SECONDS * SAMPLE_RATE) {
    throw new SpeechServiceError(
      'speech_too_long',
      `The recording is longer than ${MAX_SPEECH_SECONDS} seconds`,
      413
    )
  }

  const encoded = Buffer.allocUnsafe(sampleCount * BYTES_PER_FLOAT_SAMPLE)
  for (let index = 0; index < sampleCount; index++) {
    const sample = samples.readInt16LE(index * BYTES_PER_PCM_SAMPLE)
    encoded.writeFloatLE(sample < 0 ? sample / 0x8000 : sample / 0x7fff, index * 4)
  }
  return encoded
}

const audioMessage = ({ taskId, data, isFinal, timeStart }) => ({
  task_id: taskId,
  source: 'mic',
  data,
  is_final: isFinal,
  time_start: timeStart,
  seg_duration: SEGMENT_SECONDS,
  seg_overlap: OVERLAP_SECONDS,
  context: '',
  language: 'auto',
})

const readRecognition = async (data) => {
  if (typeof data === 'string') {
    return JSON.parse(data)
  }
  if (data instanceof ArrayBuffer) {
    return JSON.parse(Buffer.from(data).toString('utf8'))
  }
  if (typeof data?.text === 'function') {
    return JSON.parse(await data.text())
  }
  throw new Error('Unexpected recognition message type')
}

/**
 * Run one recording on a dedicated connection. CapsWriter owns a single audio
 * buffer per socket, so connections must never be pooled between requests.
 */
export const transcribeWithCapsWriter = async (audio, options = {}) => {
  const url = normalizeCapsWriterUrl(options.url)
  const signal = options.signal
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError')
  }

  const encoded = encodeCapsWriterAudio(audio)
  const durationSeconds = encoded.length / BYTES_PER_FLOAT_SAMPLE / SAMPLE_RATE
  const timeoutMs =
    options.timeoutMs ?? Math.max(DEFAULT_TIMEOUT_MS, durationSeconds * 3_000 + 30_000)
  const taskId = randomUUID()
  const timeStart = Date.now() / 1000
  const socket = new WebSocket(url, ['binary'])

  return await new Promise((resolve, reject) => {
    let settled = false
    let timer

    const cleanup = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      socket.removeEventListener('open', open)
      socket.removeEventListener('message', receive)
      socket.removeEventListener('error', fail)
      socket.removeEventListener('close', closed)
    }
    const finish = (callback, value) => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      try {
        socket.close(1000)
      } catch {
        // The connection may already be closed.
      }
      callback(value)
    }
    const abort = () => finish(reject, signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    const open = () => {
      try {
        const bytesPerSecond = SAMPLE_RATE * BYTES_PER_FLOAT_SAMPLE
        for (let offset = 0; offset < encoded.length; offset += bytesPerSecond) {
          socket.send(
            JSON.stringify(
              audioMessage({
                taskId,
                data: encoded
                  .subarray(offset, Math.min(offset + bytesPerSecond, encoded.length))
                  .toString('base64'),
                isFinal: false,
                timeStart,
              })
            )
          )
        }
        socket.send(JSON.stringify(audioMessage({ taskId, data: '', isFinal: true, timeStart })))
      } catch {
        finish(
          reject,
          new SpeechServiceError(
            'speech_service_unavailable',
            'Unable to send audio to the CapsWriter service'
          )
        )
      }
    }
    const receive = async (event) => {
      try {
        const message = await readRecognition(event.data)
        if (!message || message.task_id !== taskId || typeof message.is_final !== 'boolean') {
          return
        }
        if (!message.is_final) {
          return
        }
        if (typeof message.text !== 'string') {
          throw new Error('Recognition result has no text')
        }
        finish(resolve, message.text)
      } catch {
        finish(
          reject,
          new SpeechServiceError(
            'speech_protocol_error',
            'The CapsWriter service returned an incompatible recognition response'
          )
        )
      }
    }
    const fail = () =>
      finish(
        reject,
        new SpeechServiceError(
          'speech_service_unavailable',
          'Unable to connect to the CapsWriter service'
        )
      )
    const closed = () => {
      if (!settled) {
        finish(
          reject,
          new SpeechServiceError(
            'speech_service_unavailable',
            'The CapsWriter service closed the connection before returning a result'
          )
        )
      }
    }

    socket.addEventListener('open', open)
    socket.addEventListener('message', receive)
    socket.addEventListener('error', fail)
    socket.addEventListener('close', closed)
    signal?.addEventListener('abort', abort, { once: true })
    timer = setTimeout(
      () =>
        finish(
          reject,
          new SpeechServiceError(
            'speech_timeout',
            'The CapsWriter service did not finish recognition in time',
            504
          )
        ),
      timeoutMs
    )
  })
}
