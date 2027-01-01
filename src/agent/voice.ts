/** 한국어 음성 인식과 읽어주기. 지원하지 않으면 이유를 한글로 알려 준다. */
interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

const ERRORS: Record<string, string> = {
  'not-allowed': '마이크 권한이 없어요. VR을 나가서 마이크를 허용해 주세요.',
  'service-not-allowed': '이 브라우저가 음성 인식을 막고 있어요. 카드를 눌러 주세요.',
  'no-speech': '아무 소리도 못 들었어요. 다시 눌러서 말해 주세요.',
  'audio-capture': '마이크를 찾지 못했어요.',
  network: '음성 인식 서버에 연결하지 못했어요.',
  'language-not-supported': '이 기기는 한국어 음성 인식을 지원하지 않아요.',
};

export interface ListenHandlers {
  onText(text: string): void;
  onDone(text: string): void;
  onFail(message: string): void;
}

function recognitionClass(): (new () => Recognition) | undefined {
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const voiceSupported = (): boolean => !!recognitionClass();

/** 듣기를 시작하고, 취소 함수를 돌려준다. */
export function listen(h: ListenHandlers): () => void {
  const Recognizer = recognitionClass();
  if (!Recognizer) {
    h.onFail('이 브라우저에서는 음성 인식을 쓸 수 없어요. 앞의 카드를 눌러 주세요.');
    return () => {};
  }
  const r = new Recognizer();
  let heard = '';
  let closed = false;
  const close = (then: () => void) => {
    if (closed) return;
    closed = true;
    then();
  };
  r.lang = 'ko-KR';
  r.interimResults = true;
  r.continuous = false;
  r.onresult = (e) => {
    if (closed) return;
    heard = Array.from(e.results, (x) => x[0].transcript).join(' ').trim();
    h.onText(heard);
  };
  r.onerror = (e) => close(() => h.onFail(ERRORS[e.error] ?? `음성 인식 오류: ${e.error}`));
  r.onend = () => close(() => (heard ? h.onDone(heard) : h.onFail(ERRORS['no-speech'])));
  try {
    r.start();
  } catch (error) {
    close(() => h.onFail(`음성 인식을 시작하지 못했어요: ${String(error)}`));
  }
  return () => close(() => r.abort());
}

/** 한국어 목소리가 있으면 읽어 준다. 없으면 false. */
export function speak(text: string): boolean {
  const synth = window.speechSynthesis;
  const voice = synth?.getVoices().find((v) => v.lang.startsWith('ko'));
  if (!voice) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.pitch = 1.25;
  synth.speak(u);
  return true;
}
export const hush = (): void => window.speechSynthesis?.cancel();
