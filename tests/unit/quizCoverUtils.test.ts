import {
  getQuizCoverMonogram,
  getQuizCoverToneIndex,
  QUIZ_COVER_TONE_COUNT,
} from '../../src/utils/quizCoverUtils';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

function runTests() {
  console.log('Running quizCoverUtils unit tests...');

  assert(getQuizCoverMonogram('Lịch sử Đảng') === 'LS', 'Multi-word Vietnamese title produces LS');
  assert(
    getQuizCoverMonogram('Đề trắc nghiệm lịch sử Đảng số 01') === 'ĐT',
    'Preserves Vietnamese Đ in monogram ĐT',
  );
  assert(getQuizCoverMonogram('Chuong 1 - 255 cau') === 'C1', 'Alphanumeric tokens produce C1');
  assert(getQuizCoverMonogram('Toán') === 'TO', 'Single word takes first 2 characters');
  assert(getQuizCoverMonogram('A') === 'A', 'Single 1-char word returns A');
  assert(getQuizCoverMonogram('') === 'QZ', 'Empty title falls back to QZ');
  assert(getQuizCoverMonogram('--- !!! ---') === 'QZ', 'Punctuation-only title falls back to QZ');

  const seeds = ['', 'lsd-set-01', 'lsd-set-02', '3b6372c8-a51f-44d3-80ab-85b4025840f1', 'Đề 01'];
  for (const seed of seeds) {
    const idx = getQuizCoverToneIndex(seed);
    assert(
      Number.isInteger(idx) && idx >= 0 && idx < QUIZ_COVER_TONE_COUNT,
      `Tone index ${idx} is in [0, ${QUIZ_COVER_TONE_COUNT - 1}] for "${seed}"`,
    );
    assert(idx === getQuizCoverToneIndex(seed), `Tone index is deterministic for "${seed}"`);
  }

  console.log('All quizCoverUtils tests completed successfully!');
}

try {
  runTests();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
