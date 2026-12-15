import type {MeetingAudioStorage,MeetingAudioReadResult,MeetingAudioUploadResult} from '../../../server/meetingAudioStorage.js';
const STORAGE_GENERATION='9007199254740993';
type FakeObject=MeetingAudioReadResult;
interface DeferredUpload{entered:Promise<void>;arrive:()=>void;release:()=>void;}
export function makeFakeStorage(): {
  readonly storage: MeetingAudioStorage;
  readonly uploadCount: () => number;
  readonly readCount: () => number;
  readonly setDeferredSegment: (segmentIndex: number, gate: DeferredUpload & { readonly wait: Promise<void> }) => void;
  readonly setFailureMode: (segmentIndex: number, mode: 'store-then-throw' | 'throw-before-store') => void;
  readonly completeOriginalWrite: (segmentIndex: number, bytes: Uint8Array, mime: string) => void;
  readonly clear: () => void;
} {
  const objects = new Map<string, FakeObject>();
  const keys = new Map<number, string>();
  const failures = new Map<number, 'store-then-throw' | 'throw-before-store'>();
  const deferred = new Map<number, DeferredUpload & { readonly wait: Promise<void> }>();
  let uploads = 0;
  let reads = 0;
  const segmentIndexFor = (key: string): number => {
    const match = /\/(0|[1-9][0-9]*)\.(?:webm|ogg|m4a|mp3|wav)$/u.exec(key);
    if (!match) throw new Error('MEETING_AUDIO_FAKE_KEY_INVALID');
    return Number(match[1]);
  };
  const putObject = (key: string, bytes: Uint8Array, mime: string): FakeObject => {
    const copy = Uint8Array.from(bytes);
    const result: FakeObject = {
      bytes: copy,
      contentType: mime,
      generation: STORAGE_GENERATION,
      size: copy.byteLength,
    };
    objects.set(key, result);
    return result;
  };
  const storage: MeetingAudioStorage = {
    async upload(key, bytes, mime): Promise<MeetingAudioUploadResult> {
      uploads += 1;
      const segmentIndex = segmentIndexFor(key);
      keys.set(segmentIndex, key);
      const gate = deferred.get(segmentIndex);
      if (gate) {
        // The operation intentionally remains independent of the HTTP request's
        // authorization lifetime. This models a storage write already in flight.
        gate.arrive();
        await gate.wait;
      }
      if (objects.has(key)) throw Object.assign(new Error('FAKE_CREATE_ONLY_CONFLICT'), { code: 'MEETING_STORAGE_CONFLICT' });
      const failure = failures.get(segmentIndex);
      if (failure === 'throw-before-store') {
        failures.delete(segmentIndex);
        throw Object.assign(new Error('FAKE_OUTCOME_UNKNOWN'), { code: 'MEETING_STORAGE_UNAVAILABLE' });
      }
      const object = putObject(key, bytes, mime);
      if (failure === 'store-then-throw') {
        failures.delete(segmentIndex);
        throw Object.assign(new Error('FAKE_OUTCOME_UNKNOWN_AFTER_STORE'), { code: 'MEETING_STORAGE_UNAVAILABLE' });
      }
      return { contentType: object.contentType, generation: object.generation, size: object.size };
    },
    async read(key): Promise<MeetingAudioReadResult> {
      reads += 1;
      const object = objects.get(key);
      if (!object) throw Object.assign(new Error('FAKE_OBJECT_NOT_FOUND'), { code: 'MEETING_STORAGE_UNAVAILABLE' });
      return { ...object, bytes: Uint8Array.from(object.bytes) };
    },
    async delete(key, generation): Promise<void> {
      const object = objects.get(key);
      if (object && object.generation === generation) objects.delete(key);
    },
  };
  return {
    storage,
    uploadCount: () => uploads,
    readCount: () => reads,
    setDeferredSegment: (segmentIndex, gate) => deferred.set(segmentIndex, gate),
    setFailureMode: (segmentIndex, mode) => failures.set(segmentIndex, mode),
    completeOriginalWrite: (segmentIndex, bytes, mime) => {
      const key = keys.get(segmentIndex);
      if (!key) throw new Error('MEETING_AUDIO_ORIGINAL_OPERATION_NOT_FOUND');
      if (!objects.has(key)) putObject(key, bytes, mime);
    },
    clear: () => objects.clear(),
  };
}
