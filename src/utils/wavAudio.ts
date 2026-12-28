export interface PreparedPiperAudio {
  blob: Blob;
  durationSec: number;
  frameSec: number;
  /** Progresso acumulado normalizado [0..1] da fala ativa por frame */
  voicedCurve: Float32Array | null;
}

const FRAME_MS = 10;
const LEAD_CUSHION_SEC = 0.018;
const TAIL_CUSHION_SEC = 0.036;
const FADE_IN_SEC = 0.008;
const FADE_OUT_SEC = 0.014;

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

/**
 * Analisa um WAV PCM 16-bit do Piper para:
 * 1. Remover silêncio morto no início e no fim (mantendo micro-fade anti-clique)
 * 2. Gerar a curva de energia de fala ativa (`voicedCurve`) por frame de 10ms,
 *    permitindo sincronizar o marca-texto diretamente com as sílabas reais.
 */
export async function preparePiperWav(blob: Blob): Promise<PreparedPiperAudio> {
  try {
    const buffer = await blob.arrayBuffer();
    if (buffer.byteLength < 44) {
      return { blob, durationSec: 0, frameSec: FRAME_MS / 1000, voicedCurve: null };
    }

    const view = new DataView(buffer);
    if (
      readAscii(view, 0, 4) !== 'RIFF' ||
      readAscii(view, 8, 4) !== 'WAVE'
    ) {
      return { blob, durationSec: 0, frameSec: FRAME_MS / 1000, voicedCurve: null };
    }

    let offset = 12;
    let audioFormat = 0;
    let numChannels = 0;
    let sampleRate = 0;
    let bitsPerSample = 0;
    let dataOffset = -1;
    let dataSize = 0;

    while (offset + 8 <= view.byteLength) {
      const chunkId = readAscii(view, offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);
      const bodyOffset = offset + 8;

      if (chunkId === 'fmt ' && chunkSize >= 16 && bodyOffset + 16 <= view.byteLength) {
        audioFormat = view.getUint16(bodyOffset, true);
        numChannels = view.getUint16(bodyOffset + 2, true);
        sampleRate = view.getUint32(bodyOffset + 4, true);
        bitsPerSample = view.getUint16(bodyOffset + 14, true);
      } else if (chunkId === 'data') {
        dataOffset = bodyOffset;
        dataSize = Math.min(chunkSize, view.byteLength - bodyOffset);
        break;
      }

      // Chunks RIFF são alinhados em bytes pares
      offset = bodyOffset + chunkSize + (chunkSize % 2);
    }

    if (
      audioFormat !== 1 ||
      bitsPerSample !== 16 ||
      numChannels < 1 ||
      sampleRate <= 0 ||
      dataOffset < 0 ||
      dataSize < 4
    ) {
      return { blob, durationSec: 0, frameSec: FRAME_MS / 1000, voicedCurve: null };
    }

    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = numChannels * bytesPerSample;
    const totalSamples = Math.floor(dataSize / blockAlign);
    if (totalSamples < 64) {
      return { blob, durationSec: 0, frameSec: FRAME_MS / 1000, voicedCurve: null };
    }

    const samplesPerFrame = Math.max(1, Math.round((sampleRate * FRAME_MS) / 1000));
    const frameCount = Math.ceil(totalSamples / samplesPerFrame);
    const rmsValues = new Float32Array(frameCount);
    let peakRms = 0;

    for (let f = 0; f < frameCount; f += 1) {
      const startSample = f * samplesPerFrame;
      const endSample = Math.min(totalSamples, startSample + samplesPerFrame);
      let sumSq = 0;
      let count = 0;

      for (let s = startSample; s < endSample; s += 1) {
        const bytePos = dataOffset + s * blockAlign;
        let sampleSum = 0;
        for (let ch = 0; ch < numChannels; ch += 1) {
          sampleSum += view.getInt16(bytePos + ch * 2, true) / 32768;
        }
        const mono = sampleSum / numChannels;
        sumSq += mono * mono;
        count += 1;
      }

      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      rmsValues[f] = rms;
      if (rms > peakRms) {
        peakRms = rms;
      }
    }

    if (peakRms < 0.002) {
      return {
        blob,
        durationSec: totalSamples / sampleRate,
        frameSec: FRAME_MS / 1000,
        voicedCurve: null,
      };
    }

    const silenceThreshold = Math.max(0.008, peakRms * 0.038);
    let firstActiveFrame = 0;
    while (firstActiveFrame < frameCount && rmsValues[firstActiveFrame] < silenceThreshold) {
      firstActiveFrame += 1;
    }

    let lastActiveFrame = frameCount - 1;
    while (lastActiveFrame > firstActiveFrame && rmsValues[lastActiveFrame] < silenceThreshold) {
      lastActiveFrame -= 1;
    }

    const leadSamples = Math.round(sampleRate * LEAD_CUSHION_SEC);
    const tailSamples = Math.round(sampleRate * TAIL_CUSHION_SEC);
    const trimStartSample = Math.max(0, firstActiveFrame * samplesPerFrame - leadSamples);
    const trimEndSample = Math.min(
      totalSamples,
      (lastActiveFrame + 1) * samplesPerFrame + tailSamples,
    );
    const trimmedSampleCount = Math.max(1, trimEndSample - trimStartSample);

    // Monta novo WAV enxuto preservando PCM 16-bit (garante preservesPitch no <audio>)
    const trimmedDataSize = trimmedSampleCount * blockAlign;
    const outBuffer = new ArrayBuffer(44 + trimmedDataSize);
    const outView = new DataView(outBuffer);
    const outBytes = new Uint8Array(outBuffer);
    const inBytes = new Uint8Array(buffer);

    const writeAscii = (pos: number, str: string) => {
      for (let i = 0; i < str.length; i += 1) {
        outView.setUint8(pos + i, str.charCodeAt(i));
      }
    };

    writeAscii(0, 'RIFF');
    outView.setUint32(4, 36 + trimmedDataSize, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    outView.setUint32(16, 16, true);
    outView.setUint16(20, 1, true);
    outView.setUint16(22, numChannels, true);
    outView.setUint32(24, sampleRate, true);
    outView.setUint32(28, sampleRate * blockAlign, true);
    outView.setUint16(32, blockAlign, true);
    outView.setUint16(34, bitsPerSample, true);
    writeAscii(36, 'data');
    outView.setUint32(40, trimmedDataSize, true);

    const srcStartByte = dataOffset + trimStartSample * blockAlign;
    outBytes.set(inBytes.subarray(srcStartByte, srcStartByte + trimmedDataSize), 44);

    // Micro fade-in/fade-out para eliminar cliques/estalos nas emendas entre trechos
    const fadeInSamples = Math.min(
      Math.round(sampleRate * FADE_IN_SEC),
      Math.floor(trimmedSampleCount / 4),
    );
    const fadeOutSamples = Math.min(
      Math.round(sampleRate * FADE_OUT_SEC),
      Math.floor(trimmedSampleCount / 4),
    );

    for (let s = 0; s < fadeInSamples; s += 1) {
      const gain = s / Math.max(1, fadeInSamples);
      for (let ch = 0; ch < numChannels; ch += 1) {
        const bytePos = 44 + (s * numChannels + ch) * 2;
        const val = outView.getInt16(bytePos, true);
        outView.setInt16(bytePos, Math.round(val * gain), true);
      }
    }

    for (let s = 0; s < fadeOutSamples; s += 1) {
      const gain = 1 - s / Math.max(1, fadeOutSamples);
      const sampleIdx = trimmedSampleCount - fadeOutSamples + s;
      for (let ch = 0; ch < numChannels; ch += 1) {
        const bytePos = 44 + (sampleIdx * numChannels + ch) * 2;
        const val = outView.getInt16(bytePos, true);
        outView.setInt16(bytePos, Math.round(val * gain), true);
      }
    }

    // Recalcula a curva de atividade vocal alinhada ao trecho já cortado
    const trimmedFrameCount = Math.ceil(trimmedSampleCount / samplesPerFrame);
    const activity = new Float32Array(trimmedFrameCount);
    const curveStartFrame = Math.floor(trimStartSample / samplesPerFrame);
    let totalActivity = 0;

    // Limiar um pouco mais baixo para capturar consoantes suaves (s, f, t, k)
    const softThreshold = Math.max(0.004, peakRms * 0.022);
    for (let f = 0; f < trimmedFrameCount; f += 1) {
      const srcIdx = Math.min(frameCount - 1, curveStartFrame + f);
      const rms = rmsValues[srcIdx];
      // Compressão raiz-like dá peso semelhante a vogais fortes e consoantes fracas
      const weight =
        rms >= softThreshold
          ? Math.min(1, Math.pow(rms / peakRms, 0.35))
          : 0;
      activity[f] = weight;
      totalActivity += weight;
    }

    let voicedCurve: Float32Array | null = null;
    if (totalActivity > 0.001) {
      voicedCurve = new Float32Array(trimmedFrameCount);
      let running = 0;
      for (let f = 0; f < trimmedFrameCount; f += 1) {
        running += activity[f];
        voicedCurve[f] = running / totalActivity;
      }
    }

    return {
      blob: new Blob([outBuffer], { type: 'audio/wav' }),
      durationSec: trimmedSampleCount / sampleRate,
      frameSec: FRAME_MS / 1000,
      voicedCurve,
    };
  } catch {
    return { blob, durationSec: 0, frameSec: FRAME_MS / 1000, voicedCurve: null };
  }
}

/**
 * Converte o tempo atual de reprodução em progresso acumulado da fala ativa [0..1].
 * Segura o valor estável durante pausas de vírgula/ponto e avança assim que a voz volta.
 */
export function sampleVoicedProgress(
  prepared: PreparedPiperAudio,
  timeSec: number,
  fallbackDurationSec: number,
): number {
  const duration = prepared.durationSec > 0 ? prepared.durationSec : fallbackDurationSec;
  if (duration <= 0) {
    return 0;
  }
  const clampedTime = Math.min(duration, Math.max(0, timeSec));
  const curve = prepared.voicedCurve;
  if (!curve || curve.length === 0) {
    return clampedTime / duration;
  }
  const exactIdx = clampedTime / prepared.frameSec;
  const idx = Math.floor(exactIdx);
  if (idx >= curve.length - 1) {
    return 1;
  }
  if (idx < 0) {
    return 0;
  }
  const frac = exactIdx - idx;
  return curve[idx] + (curve[idx + 1] - curve[idx]) * frac;
}
