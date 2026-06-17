import { scoreAnswer } from '../../src/engines/scoringEngine';
import { Question, AnswerOption, FillInBlankAnswer, QuestionType } from '../../src/types/models';

// Dummy objects
const mockQuestion = (type: QuestionType): Question => ({
  id: 'q1',
  quiz_set_id: 'quiz1',
  type,
  order_index: 0,
  question_text: 'Sample Question',
  explanation: null,
  image_url: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
});

const mockOptions: AnswerOption[] = [
  { id: 'opt1', question_id: 'q1', option_text: 'A', is_correct: true, order_index: 0 },
  { id: 'opt2', question_id: 'q1', option_text: 'B', is_correct: false, order_index: 1 },
  { id: 'opt3', question_id: 'q1', option_text: 'C', is_correct: false, order_index: 2 }
];

const mockFib: FillInBlankAnswer = {
  id: 'fib1',
  question_id: 'q1',
  acceptable_answers: ['correct', 'right'],
  is_case_sensitive: false
};

// Simple test assertions
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

function runTests() {
  console.log('Running scoringEngine unit tests...');

  // Test Single Choice
  const qSingle = mockQuestion(QuestionType.SINGLE_CHOICE);
  assert(
    scoreAnswer(qSingle, mockOptions, null, { selectedOptionIds: ['opt1'], textAnswer: null }).isCorrect,
    'Single choice correct answer'
  );
  assert(
    !scoreAnswer(qSingle, mockOptions, null, { selectedOptionIds: ['opt2'], textAnswer: null }).isCorrect,
    'Single choice incorrect answer'
  );

  // Test Multiple Choice
  const qMulti = mockQuestion(QuestionType.MULTIPLE_CHOICE);
  const multiOptions = [
    ...mockOptions,
    { id: 'opt4', question_id: 'q1', option_text: 'D', is_correct: true, order_index: 3 }
  ];
  assert(
    scoreAnswer(qMulti, multiOptions, null, { selectedOptionIds: ['opt1', 'opt4'], textAnswer: null }).isCorrect,
    'Multiple choice all correct answers'
  );
  assert(
    !scoreAnswer(qMulti, multiOptions, null, { selectedOptionIds: ['opt1'], textAnswer: null }).isCorrect,
    'Multiple choice partially correct answers'
  );
  assert(
    !scoreAnswer(qMulti, multiOptions, null, { selectedOptionIds: ['opt1', 'opt2', 'opt4'], textAnswer: null }).isCorrect,
    'Multiple choice correct + incorrect answers'
  );

  // Test Fill In Blank
  const qFib = mockQuestion(QuestionType.FILL_IN_BLANK);
  assert(
    scoreAnswer(qFib, [], mockFib, { selectedOptionIds: [], textAnswer: 'correct' }).isCorrect,
    'Fill in blank exact match'
  );
  assert(
    scoreAnswer(qFib, [], mockFib, { selectedOptionIds: [], textAnswer: '  CORRECT  ' }).isCorrect,
    'Fill in blank case-insensitive and trimmed match'
  );
  assert(
    !scoreAnswer(qFib, [], mockFib, { selectedOptionIds: [], textAnswer: 'wrong' }).isCorrect,
    'Fill in blank wrong answer'
  );

  // Test Open Ended
  const qOpen = mockQuestion(QuestionType.OPEN_ENDED);
  assert(
    scoreAnswer(qOpen, [], null, { selectedOptionIds: [], textAnswer: 'any answer' }).isCorrect,
    'Open ended always correct'
  );

  console.log('All scoringEngine tests completed successfully!');
}

try {
  runTests();
} catch (e: any) {
  console.error(e.message);
  process.exit(1);
}
