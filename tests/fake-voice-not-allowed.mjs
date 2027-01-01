export default async ({ page, frame }) => (frame ?? page).evaluate(() => {
  window.SpeechRecognition = class {
    start() { setTimeout(() => this.onerror({ error: 'not-allowed' }), 100); }
    abort() {}
  };
});
