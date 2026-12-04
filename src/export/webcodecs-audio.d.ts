// WebCodecs audio types, missing from TypeScript 5.6's DOM lib (video ones are there).
// Only what src/export/audio.ts uses. Drop this file when the DOM lib has them.
interface AudioEncoderConfig { codec: string; sampleRate: number; numberOfChannels: number; bitrate?: number; }
interface AudioEncoderSupport { supported?: boolean; config?: AudioEncoderConfig; }
interface EncodedAudioChunk { readonly type: 'key' | 'delta'; readonly timestamp: number; readonly duration: number | null; readonly byteLength: number; copyTo(dest: AllowSharedBufferSource): void; }
interface EncodedAudioChunkMetadata { decoderConfig?: { codec: string; sampleRate: number; numberOfChannels: number; description?: BufferSource; }; }
interface AudioDataInit { format: 'f32-planar' | 'f32' | 's16' | 's16-planar'; sampleRate: number; numberOfFrames: number; numberOfChannels: number; timestamp: number; data: BufferSource; }
interface AudioData { close(): void; }
declare var AudioData: { prototype: AudioData; new (init: AudioDataInit): AudioData; };
interface AudioEncoderInit { output: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void; error: (e: DOMException) => void; }
interface AudioEncoder { readonly encodeQueueSize: number; configure(c: AudioEncoderConfig): void; encode(d: AudioData): void; flush(): Promise<void>; close(): void; }
declare var AudioEncoder: { prototype: AudioEncoder; new (init: AudioEncoderInit): AudioEncoder; isConfigSupported(c: AudioEncoderConfig): Promise<AudioEncoderSupport>; };
