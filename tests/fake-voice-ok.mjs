export default async ({ page, frame }) => (frame ?? page).evaluate(() => {
  window.SpeechRecognition = class {
    start() { setTimeout(() => this.onresult({ results: [[{ transcript: '달을 띄워줘' }]] }), 5000); setTimeout(() => this.onend(), 5500); }
    abort() {}
  };
});
